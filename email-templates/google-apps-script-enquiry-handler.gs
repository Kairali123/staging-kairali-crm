/**
 * ============================================================================
 * KAIRALI AYURVEDIC PRODUCTS — NEW LAUNCH ENQUIRY HANDLER (Google Apps Script)
 * ============================================================================
 * Target Sheet:
 * https://docs.google.com/spreadsheets/d/1XDDjOCinrfBSZPvghSz2x7eUKnr5LBwtBkaHOKL5DB0/edit?gid=0#gid=0
 *
 * Features:
 * 1. Atomic LockService (30s lock) — prevents race conditions / missed rows
 * 2. Strict server-side validation (10-digit Indian mobile, email, required fields)
 * 3. Zero-duplicate protection (normalized Mobile OR Email check)
 * 4. Returns a branded Kairali Thank-You Popup Card (HTML) for email form POSTs
 *    OR JSON response when called with Accept: application/json / AJAX
 *
 * DEPLOYMENT STEPS (2 minutes):
 * 1. Open your Google Sheet -> Extensions -> Apps Script
 * 2. Paste this entire code into Code.gs and click Save (Ctrl+S / Cmd+S)
 * 3. Run `setupSheet` once from the top toolbar and grant permissions
 * 4. Click Deploy -> New deployment -> Type: Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Copy the Web App URL (ends with /exec)
 * 6. Paste that URL into `action="..."` in kairali-new-launch-email.html
 * ============================================================================
 */

var SPREADSHEET_ID = '1XDDjOCinrfBSZPvghSz2x7eUKnr5LBwtBkaHOKL5DB0';
var SHEET_GID = 0; // First tab (gid=0)

// Duplicate check mode:
// 'STRICT_CONTACT' -> Blocks if same Mobile OR same Email already exists in sheet
// 'CONTACT_AND_PRODUCT' -> Blocks if same (Mobile OR Email) + same Product already exists
var DEDUPE_MODE = 'STRICT_CONTACT';

var ALLOWED_CATEGORIES = [
  'Distributor',
  'Stockist / Super Stockist',
  'Retailer / Pharmacy',
  'Doctor / Clinic',
  'Direct Client'
];

var HEADERS = [
  'Timestamp (IST)',
  'Reference ID',
  'Enquiry Category',
  'Product of Interest',
  'Full Name',
  'Company / Store / Clinic',
  'Mobile Number',
  'Email Address',
  'City & State',
  'Message / Requirement',
  'Source'
];

/**
 * Run this function ONCE from Apps Script editor to initialize & style headers.
 */
function setupSheet() {
  var sheet = getTargetSheet_();
  var firstRow = sheet.getRange(1, 1, 1, HEADERS.length).getValues()[0];
  var isEmpty = firstRow.every(function (cell) { return String(cell).trim() === ''; });

  if (isEmpty) {
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    var headerRange = sheet.getRange(1, 1, 1, HEADERS.length);
    headerRange
      .setBackground('#0D2D20')
      .setFontColor('#C9A45C')
      .setFontWeight('bold')
      .setHorizontalAlignment('left');
    sheet.setFrozenRows(1);
  }
}

/**
 * Handles GET requests (health check / accidental direct visit).
 */
function doGet(e) {
  return renderHtmlPage_(
    'Kairali Enquiry Desk Active',
    'The Kairali Ayurvedic Products New Launch Enquiry endpoint is active and ready to receive submissions.',
    null,
    'info'
  );
}

/**
 * Handles POST requests from Email Form or Web Form.
 */
function doPost(e) {
  var wantsJson = isJsonRequest_(e);
  var lock = LockService.getScriptLock();

  try {
    // Acquire script-wide lock (up to 30 seconds) so concurrent submits NEVER drop data
    lock.waitLock(30000);

    var data = extractPayload_(e);
    var validation = validateAndNormalize_(data);

    if (!validation.valid) {
      return buildResponse_(wantsJson, {
        status: 'error',
        code: 'VALIDATION_ERROR',
        title: 'Please Check Your Details',
        message: validation.errors.join(' ')
      });
    }

    var clean = validation.clean;
    var sheet = getTargetSheet_();
    ensureHeaders_(sheet);

    // Duplicate check across all existing rows
    var existingRef = findDuplicate_(sheet, clean.mobile, clean.email, clean.product);
    if (existingRef) {
      return buildResponse_(wantsJson, {
        status: 'duplicate',
        code: 'DUPLICATE_ENTRY',
        referenceId: existingRef,
        title: 'Enquiry Already Received',
        message: 'We already have your enquiry registered with mobile ' + clean.mobile + ' / email ' + clean.email + '. Our team will reach out shortly.'
      });
    }

    // Generate unique Reference ID & IST Timestamp
    var now = new Date();
    var timestamp = Utilities.formatDate(now, 'Asia/Kolkata', 'yyyy-MM-dd HH:mm:ss');
    var refId = 'KAP-' + Utilities.formatDate(now, 'Asia/Kolkata', 'yyyyMMdd') + '-' +
      String(Math.floor(1000 + Math.random() * 9000));

    // Atomic append + flush to guarantee zero data loss
    sheet.appendRow([
      timestamp,
      refId,
      clean.category,
      clean.product,
      clean.fullName,
      clean.company,
      "'" + clean.mobile, // preserve exact 10-digit string
      clean.email,
      clean.location,
      clean.message,
      clean.source
    ]);
    SpreadsheetApp.flush();

    return buildResponse_(wantsJson, {
      status: 'success',
      code: 'SAVED',
      referenceId: refId,
      title: 'Thank You for Your Enquiry!',
      message: 'Thank you, ' + clean.fullName + '. Your ' + clean.category + ' enquiry for ' + clean.product + ' has been saved successfully. Our business team will contact you within 1 business day.'
    });

  } catch (err) {
    return buildResponse_(wantsJson, {
      status: 'error',
      code: 'SERVER_ERROR',
      title: 'Unable to Save Right Now',
      message: 'We encountered a temporary issue while recording your enquiry. Please try again or email support@kairaliproducts.com / call +91-9555156156.'
    });
  } finally {
    try {
      lock.releaseLock();
    } catch (_) {}
  }
}

/* ============================================================================
 * INTERNAL HELPERS
 * ============================================================================ */

function getTargetSheet_() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    if (sheets[i].getSheetId() === SHEET_GID) {
      return sheets[i];
    }
  }
  return sheets[0];
}

function ensureHeaders_(sheet) {
  if (sheet.getLastRow() === 0) {
    setupSheet();
  }
}

function isJsonRequest_(e) {
  if (!e || !e.postData) return false;
  var type = String(e.postData.type || '').toLowerCase();
  var fmt = e.parameter && e.parameter.format ? String(e.parameter.format).toLowerCase() : '';
  return type.indexOf('application/json') !== -1 || fmt === 'json';
}

function extractPayload_(e) {
  if (e && e.postData && e.postData.contents && String(e.postData.type || '').indexOf('application/json') !== -1) {
    try {
      return JSON.parse(e.postData.contents);
    } catch (_) {}
  }
  return (e && e.parameter) ? e.parameter : {};
}

function normalizeMobile_(raw) {
  var digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.indexOf('91') === 0) {
    digits = digits.substring(2);
  } else if (digits.length === 11 && digits.indexOf('0') === 0) {
    digits = digits.substring(1);
  }
  return digits;
}

function validateAndNormalize_(data) {
  var errors = [];

  var category = String(data.Enquiry_Category || data.category || '').trim();
  var product = String(data.Product_of_Interest || data.product || 'All 4 New Launch Products').trim();
  var fullName = String(data.Full_Name || data.fullName || '').trim();
  var company = String(data.Company_or_Clinic || data.company || '').trim();
  var rawMobile = String(data.Mobile_Number || data.mobile || '').trim();
  var mobile = normalizeMobile_(rawMobile);
  var email = String(data.Email_Address || data.email || '').trim().toLowerCase();
  var location = String(data.City_and_State || data.location || '').trim();
  var message = String(data.Message || data.message || '').trim();
  var source = String(data.Source || data.source || 'Launch Email Template').trim();

  if (ALLOWED_CATEGORIES.indexOf(category) === -1) {
    errors.push('Please select a valid Enquiry Category (Distributor, Stockist, Retailer, Doctor, or Direct Client).');
  }
  if (!fullName || fullName.length < 2) {
    errors.push('Please enter your Full Name.');
  }
  if (!/^[6-9]\d{9}$/.test(mobile)) {
    errors.push('Please enter a valid 10-digit Indian Mobile Number (starting with 6-9).');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    errors.push('Please enter a valid Email Address.');
  }
  if (!location || location.length < 2) {
    errors.push('Please enter your City & State.');
  }

  return {
    valid: errors.length === 0,
    errors: errors,
    clean: {
      category: category,
      product: product,
      fullName: fullName,
      company: company || '-',
      mobile: mobile,
      email: email,
      location: location,
      message: message || '-',
      source: source
    }
  };
}

function findDuplicate_(sheet, mobile, email, product) {
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return null;

  // Columns: 2=RefID, 4=Product, 7=Mobile, 8=Email
  var rows = sheet.getRange(2, 1, lastRow - 1, 8).getValues();
  for (var i = 0; i < rows.length; i++) {
    var existingRef = String(rows[i][1] || '').trim();
    var existingProd = String(rows[i][3] || '').trim().toLowerCase();
    var existingMob = normalizeMobile_(rows[i][6]);
    var existingEmail = String(rows[i][7] || '').trim().toLowerCase();

    var contactMatch = (existingMob === mobile) || (existingEmail === email);
    if (!contactMatch) continue;

    if (DEDUPE_MODE === 'STRICT_CONTACT') {
      return existingRef || ('ROW-' + (i + 2));
    }
    if (DEDUPE_MODE === 'CONTACT_AND_PRODUCT' && existingProd === product.toLowerCase()) {
      return existingRef || ('ROW-' + (i + 2));
    }
  }
  return null;
}

function buildResponse_(wantsJson, payload) {
  if (wantsJson) {
    return ContentService
      .createTextOutput(JSON.stringify(payload))
      .setMimeType(ContentService.MimeType.JSON);
  }
  return renderHtmlPage_(payload.title, payload.message, payload.referenceId, payload.status);
}

/**
 * Renders a premium Kairali Thank-You Popup Card confirmation page.
 */
function renderHtmlPage_(title, message, refId, status) {
  var badgeText = status === 'success'
    ? 'ENQUIRY CONFIRMED'
    : (status === 'duplicate' ? 'ALREADY REGISTERED' : 'ACTION REQUIRED');
  var badgeBg = status === 'success'
    ? '#0D2D20'
    : (status === 'duplicate' ? '#7B5D20' : '#991B1B');
  var iconChar = status === 'success' ? '&#10003;' : (status === 'duplicate' ? '&#8505;' : '&#33;');

  var refHtml = refId
    ? '<div style="margin:18px auto 0 auto; display:inline-block; background:#F3EDE0; border:1px solid #C9A45C; border-radius:6px; padding:8px 18px; font-size:13px; color:#0D2D20;">Reference ID: <strong>' + escapeHtml_(refId) + '</strong></div>'
    : '';

  var html = '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + escapeHtml_(title) + ' | Kairali Ayurvedic Products</title></head>' +
    '<body style="margin:0; padding:24px; background:#0D2D20; font-family:Arial,Helvetica,sans-serif; min-height:100vh; display:flex; align-items:center; justify-content:center; box-sizing:border-box;">' +
    '<div style="max-width:520px; width:100%; background:#FBF8F0; border:2px solid #C9A45C; border-radius:12px; padding:36px 28px; text-align:center; box-shadow:0 20px 50px rgba(0,0,0,0.35);">' +
    '<div style="width:58px; height:58px; line-height:58px; border-radius:50%; background:' + badgeBg + '; color:#C9A45C; font-size:26px; font-weight:bold; margin:0 auto 16px auto;">' + iconChar + '</div>' +
    '<div style="font-size:11px; letter-spacing:2px; color:#7B5D20; font-weight:bold; text-transform:uppercase; margin-bottom:8px;">' + badgeText + '</div>' +
    '<h1 style="margin:0 0 12px 0; font-family:Georgia,serif; font-size:26px; color:#0D2D20; font-weight:normal;">' + escapeHtml_(title) + '</h1>' +
    '<p style="margin:0; font-size:14px; line-height:22px; color:#343A32;">' + escapeHtml_(message) + '</p>' +
    refHtml +
    '<div style="margin-top:26px;">' +
    '<a href="https://launch-landing-page-chi.vercel.app/" style="display:inline-block; background:#0D2D20; color:#FFFFFF; text-decoration:none; font-size:13px; font-weight:bold; padding:12px 26px; border-radius:5px; border:1px solid #C9A45C;">Visit Kairali New Launch Showcase &rarr;</a>' +
    '</div>' +
    '<p style="margin:20px 0 0 0; font-size:12px; color:#535C50;">Kairali Ayurvedic Products Pvt. Ltd. &middot; Helpline: +91-9555156156</p>' +
    '</div></body></html>';

  return HtmlService.createHtmlOutput(html)
    .setTitle(title + ' | Kairali Ayurvedic Products')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function escapeHtml_(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

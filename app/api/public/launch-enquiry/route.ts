import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { google } from 'googleapis';
import { getPool } from '@/lib/db';
import { authorizeApiRequest } from '@/lib/api-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SPREADSHEET_ID = '1XDDjOCinrfBSZPvghSz2x7eUKnr5LBwtBkaHOKL5DB0';
const SERVICE_ACCOUNT_EMAIL = 'kairali-crm-sync@kairali-crm-sync.iam.gserviceaccount.com';

// Lightweight per-IP sliding window rate limiter (12 submissions / 10 minutes)
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 12;
const ipHits = new Map<string, number[]>();

function isRateLimited(req: NextRequest): boolean {
  const fwd = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || 'unknown';
  const ip = fwd.split(',')[0].trim() || 'unknown';
  const now = Date.now();
  const recent = (ipHits.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_REQUESTS) {
    ipHits.set(ip, recent);
    return true;
  }
  recent.push(now);
  ipHits.set(ip, recent);
  if (ipHits.size > 2000) {
    for (const [k, v] of ipHits.entries()) {
      if (v.every((ts) => now - ts >= RATE_WINDOW_MS)) ipHits.delete(k);
    }
  }
  return false;
}

/**
 * Neutralizes spreadsheet formula injection (=, +, -, @, tab, CR) before writing to Google Sheets.
 */
function sanitizeSheetCell(val: string, maxLen = 500): string {
  const cleaned = String(val || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, maxLen);
  if (/^[=+\-@\t\r]/.test(cleaned)) {
    return `'${cleaned}`;
  }
  return cleaned;
}

export async function GET(req: NextRequest) {
  // Public callers only receive a minimal health check — never expose sheet IDs or service accounts publicly.
  const isAuthorized = await authorizeApiRequest(req);
  if (!isAuthorized) {
    return NextResponse.json(
      { ok: true, service: 'launch-enquiry' },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const rawJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!rawJson) {
    return NextResponse.json({
      ok: false,
      sheetConnected: false,
      error: 'GOOGLE_SERVICE_ACCOUNT_JSON is not configured on server',
    });
  }
  try {
    const creds = JSON.parse(rawJson);
    const auth = new google.auth.GoogleAuth({
      credentials: creds,
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });
    const sheets = google.sheets({ version: 'v4', auth });
    const meta = await sheets.spreadsheets.get({
      spreadsheetId: SPREADSHEET_ID,
      fields: 'properties(title),sheets(properties(sheetId,title))',
    });

    let syncedPendingCount = 0;
    if (req.nextUrl.searchParams.get('sync') === '1') {
      try {
        const pool = await getPool();
        await ensureMySqlTable(pool);
        const [pendingRows] = await pool.query<any[]>(
          `SELECT * FROM launch_enquiries WHERE sheet_synced = 0 ORDER BY created_at ASC LIMIT 100`
        );
        for (const r of pendingRows || []) {
          const ts = r.created_at ? formatIstTimestamp(new Date(r.created_at)) : formatIstTimestamp(new Date());
          const vals = [
            sanitizeSheetCell(ts, 40),
            sanitizeSheetCell(String(r.reference_id || ''), 40),
            sanitizeSheetCell(String(r.enquiry_category || ''), 60),
            sanitizeSheetCell(String(r.product_of_interest || ''), 180),
            sanitizeSheetCell(String(r.full_name || ''), 120),
            sanitizeSheetCell(String(r.company_or_clinic || '-'), 160),
            sanitizeSheetCell(String(r.mobile_number || ''), 20),
            sanitizeSheetCell(String(r.email_address || ''), 160),
            sanitizeSheetCell(String(r.city_and_state || ''), 120),
            sanitizeSheetCell(String(r.message || '-'), 500),
            sanitizeSheetCell(String(r.source || 'Launch Email Template'), 80),
          ];
          const res = await syncToGoogleSheet(vals, String(r.mobile_number || ''), String(r.email_address || ''));
          if (res.synced || res.duplicateRef) {
            await pool.query(`UPDATE launch_enquiries SET sheet_synced = 1 WHERE id = ?`, [r.id]);
            if (res.synced) syncedPendingCount++;
          }
        }
      } catch (syncErr) {
        console.warn('[api/public/launch-enquiry GET sync] error:', (syncErr as Error)?.message);
      }
    }

    return NextResponse.json({
      ok: true,
      sheetConnected: true,
      spreadsheetTitle: meta.data.properties?.title || null,
      firstTab: meta.data.sheets?.[0]?.properties?.title || null,
      syncedPendingCount,
    });
  } catch (err: any) {
    return NextResponse.json({
      ok: false,
      sheetConnected: false,
      serviceAccountEmail: SERVICE_ACCOUNT_EMAIL,
      error: err?.message || 'Unable to access Google Sheet',
    });
  }
}

const ALLOWED_CATEGORIES = [
  'Distributor',
  'Stockist / Super Stockist',
  'Retailer / Pharmacy',
  'Doctor / Clinic',
  'Direct Client',
  'Others',
];

const SHEET_HEADERS = [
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
  'Source',
];

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeMobile(raw: unknown): string {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  return digits;
}

function formatIstTimestamp(date: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

function renderConfirmationHtml(opts: {
  status: 'success' | 'duplicate' | 'error';
  title: string;
  message: string;
  referenceId?: string | null;
}) {
  const badgeText =
    opts.status === 'success'
      ? 'ENQUIRY CONFIRMED'
      : opts.status === 'duplicate'
        ? 'ALREADY REGISTERED'
        : 'PLEASE CHECK DETAILS';
  const badgeBg =
    opts.status === 'success'
      ? '#0D2D20'
      : opts.status === 'duplicate'
        ? '#7B5D20'
        : '#991B1B';
  const iconChar = opts.status === 'success' ? '&#10003;' : opts.status === 'duplicate' ? '&#8505;' : '&#33;';

  const refBlock = opts.referenceId
    ? `<div style="margin:18px auto 0 auto;display:inline-block;background:#F3EDE0;border:1px solid #C9A45C;border-radius:6px;padding:8px 18px;font-size:13px;color:#0D2D20;">Reference ID: <strong>${escapeHtml(opts.referenceId)}</strong></div>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(opts.title)} | Kairali Ayurvedic Products</title>
</head>
<body style="margin:0;padding:24px;background:#0D2D20;font-family:Arial,Helvetica,sans-serif;min-height:100vh;display:flex;align-items:center;justify-content:center;box-sizing:border-box;">
  <div style="max-width:540px;width:100%;background:#FBF8F0;border:2px solid #C9A45C;border-radius:14px;padding:38px 28px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,0.38);">
    <img src="https://www.kairaliproducts.in/cdn/shop/files/Kairali_Ayurvedic_Product_Logo.png?v=1748337714&width=240" alt="Kairali Ayurvedic Products" width="110" style="display:block;margin:0 auto 18px auto;" />
    <div style="width:54px;height:54px;line-height:54px;border-radius:50%;background:${badgeBg};color:#C9A45C;font-size:24px;font-weight:bold;margin:0 auto 14px auto;">${iconChar}</div>
    <div style="font-size:11px;letter-spacing:2px;color:#7B5D20;font-weight:bold;text-transform:uppercase;margin-bottom:8px;">${badgeText}</div>
    <h1 style="margin:0 0 12px 0;font-family:Georgia,serif;font-size:26px;color:#0D2D20;font-weight:normal;">${escapeHtml(opts.title)}</h1>
    <p style="margin:0;font-size:14px;line-height:22px;color:#343A32;">${escapeHtml(opts.message)}</p>
    ${refBlock}
    <p style="margin:24px 0 0 0;font-size:12px;color:#535C50;">Kairali Ayurvedic Products Pvt. Ltd. &middot; Helpline: +91-9555156156 &middot; support@kairaliproducts.com</p>
  </div>
</body>
</html>`;

  return new NextResponse(html, {
    status: opts.status === 'error' ? 400 : 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

async function ensureMySqlTable(pool: Awaited<ReturnType<typeof getPool>>) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS launch_enquiries (
      id VARCHAR(36) PRIMARY KEY,
      reference_id VARCHAR(32) NOT NULL,
      enquiry_category VARCHAR(60) NOT NULL,
      product_of_interest VARCHAR(180) NOT NULL,
      full_name VARCHAR(120) NOT NULL,
      company_or_clinic VARCHAR(160) NULL,
      mobile_number VARCHAR(20) NOT NULL,
      email_address VARCHAR(160) NOT NULL,
      city_and_state VARCHAR(120) NOT NULL,
      message TEXT NULL,
      source VARCHAR(80) NOT NULL,
      sheet_synced TINYINT(1) NOT NULL DEFAULT 0,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      UNIQUE KEY uq_launch_mobile (mobile_number),
      UNIQUE KEY uq_launch_email (email_address)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

async function syncToGoogleSheet(rowValues: string[], mobile: string, email: string): Promise<{
  synced: boolean;
  duplicateRef: string | null;
  error?: string;
}> {
  const rawJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!rawJson) {
    return { synced: false, duplicateRef: null, error: 'GOOGLE_SERVICE_ACCOUNT_JSON not configured' };
  }

  try {
    const auth = new google.auth.GoogleAuth({
      credentials: JSON.parse(rawJson),
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });
    const sheets = google.sheets({ version: 'v4', auth });

    // Resolve first tab title cleanly
    const meta = await sheets.spreadsheets.get({
      spreadsheetId: SPREADSHEET_ID,
      fields: 'sheets(properties(sheetId,title))',
    });
    const firstSheet = meta.data.sheets?.[0]?.properties;
    const sheetTitle = firstSheet?.title || 'Sheet1';
    const rangePrefix = `'${sheetTitle.replace(/'/g, "''")}'`;

    // Read existing rows for header check + duplicate prevention
    const existing = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ID,
      range: `${rangePrefix}!A:H`,
    });
    const rows = existing.data.values || [];

    if (rows.length === 0) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ID,
        range: `${rangePrefix}!A1:K1`,
        valueInputOption: 'RAW',
        requestBody: { values: [SHEET_HEADERS] },
      });
    } else {
      for (let i = 1; i < rows.length; i++) {
        const existingRef = String(rows[i]?.[1] || '').trim();
        const existingMob = normalizeMobile(rows[i]?.[6]);
        const existingEmail = String(rows[i]?.[7] || '').trim().toLowerCase();
        if ((existingMob && existingMob === mobile) || (existingEmail && existingEmail === email)) {
          return { synced: false, duplicateRef: existingRef || `ROW-${i + 1}` };
        }
      }
    }

    await sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_ID,
      range: `${rangePrefix}!A:K`,
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: [rowValues] },
    });

    return { synced: true, duplicateRef: null };
  } catch (err: any) {
    console.error('[api/public/launch-enquiry] Google Sheet sync error:', err?.message || err);
    return { synced: false, duplicateRef: null, error: err?.message || 'Sheet sync failed' };
  }
}

async function parseRequestBody(req: NextRequest): Promise<{ payload: Record<string, string>; wantsJson: boolean }> {
  const contentType = (req.headers.get('content-type') || '').toLowerCase();
  const accept = (req.headers.get('accept') || '').toLowerCase();
  const wantsJson = contentType.includes('application/json') || accept.includes('application/json');

  if (contentType.includes('application/json')) {
    const json = await req.json();
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(json || {})) {
      out[k] = typeof v === 'string' ? v : String(v ?? '');
    }
    return { payload: out, wantsJson: true };
  }

  const formData = await req.formData();
  const out: Record<string, string> = {};
  for (const [k, v] of formData.entries()) {
    out[k] = typeof v === 'string' ? v : '';
  }
  return { payload: out, wantsJson };
}

export async function POST(req: NextRequest) {
  let wantsJson = false;
  try {
    if (isRateLimited(req)) {
      const msg = 'Too many enquiry requests from this connection. Please try again after a few minutes or call +91-9555156156.';
      const ct = (req.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('application/json')) {
        return NextResponse.json({ success: false, status: 'error', error: msg }, { status: 429 });
      }
      return renderConfirmationHtml({ status: 'error', title: 'Please Wait a Moment', message: msg });
    }

    const parsed = await parseRequestBody(req);
    wantsJson = parsed.wantsJson;
    const data = parsed.payload;

    const category = String(data.Enquiry_Category || data.category || '').trim().slice(0, 60);
    const product = String(data.Product_of_Interest || data.product || 'All 4 New Launch Products').trim().slice(0, 180);
    const fullName = String(data.Full_Name || data.fullName || '').trim().slice(0, 100);
    const company = String(data.Company_or_Clinic || data.company || '').trim().slice(0, 140);
    const mobile = normalizeMobile(data.Mobile_Number || data.mobile || '');
    const email = String(data.Email_Address || data.email || '').trim().toLowerCase().slice(0, 150);
    const location = String(data.City_and_State || data.location || '').trim().slice(0, 100);
    const message = String(data.Message || data.message || '').trim().slice(0, 500);
    const source = String(data.Source || data.source || 'Launch Email Template').trim().slice(0, 80);

    const errors: string[] = [];
    if (!ALLOWED_CATEGORIES.includes(category)) {
      errors.push('Please select a valid Enquiry Category.');
    }
    if (fullName.length < 2) {
      errors.push('Please enter your Full Name.');
    }
    if (!/^[6-9]\d{9}$/.test(mobile)) {
      errors.push('Please enter a valid 10-digit Indian Mobile Number (starting with 6-9).');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      errors.push('Please enter a valid Email Address.');
    }
    if (location.length < 2) {
      errors.push('Please enter your City & State.');
    }

    if (errors.length > 0) {
      const msg = errors.join(' ');
      if (wantsJson) {
        return NextResponse.json({ success: false, status: 'error', error: msg }, { status: 400 });
      }
      return renderConfirmationHtml({
        status: 'error',
        title: 'Enquiry Not Saved — Invalid Details',
        message: msg,
      });
    }

    const now = new Date();
    const timestamp = formatIstTimestamp(now);
    const ymd = timestamp.slice(0, 10).replace(/\D/g, '');
    const refId = `KAP-${ymd || '2026'}-${Math.floor(1000 + Math.random() * 9000)}`;

    // 1. Check MySQL backup table for already-synced duplicates (if unsynced, allow syncing to Sheet now!)
    let pool: Awaited<ReturnType<typeof getPool>> | null = null;
    let existingUnsyncedId: string | null = null;
    try {
      pool = await getPool();
      await ensureMySqlTable(pool);
      const [existingRows] = await pool.query<any[]>(
        `SELECT id, reference_id, sheet_synced FROM launch_enquiries WHERE mobile_number = ? OR email_address = ? LIMIT 1`,
        [mobile, email]
      );
      if (existingRows?.length > 0) {
        const existingRow = existingRows[0];
        if (Number(existingRow.sheet_synced) === 1) {
          const existingRef = String(existingRow.reference_id || '');
          const dupMsg = `Your enquiry is already registered with mobile ${mobile} / email ${email}. Our team will contact you shortly.`;
          if (wantsJson) {
            return NextResponse.json({
              success: true,
              status: 'duplicate',
              referenceId: existingRef,
              title: 'Enquiry Already Received',
              message: dupMsg,
            });
          }
          return renderConfirmationHtml({
            status: 'duplicate',
            title: 'Enquiry Already Received',
            message: dupMsg,
            referenceId: existingRef,
          });
        } else {
          // Was saved to MySQL before Sheet access was granted — sync it to Sheet now!
          existingUnsyncedId = String(existingRow.id);
        }
      }
    } catch (dbErr) {
      console.warn('[api/public/launch-enquiry] MySQL pre-check skipped:', (dbErr as Error)?.message);
    }

    // 2. Sync to Google Sheet (with RAW + formula-injection sanitization & Sheet-level duplicate check)
    const rowValues = [
      sanitizeSheetCell(timestamp, 40),
      sanitizeSheetCell(refId, 40),
      sanitizeSheetCell(category, 60),
      sanitizeSheetCell(product, 180),
      sanitizeSheetCell(fullName, 100),
      sanitizeSheetCell(company || '-', 140),
      sanitizeSheetCell(mobile, 20),
      sanitizeSheetCell(email, 150),
      sanitizeSheetCell(location, 100),
      sanitizeSheetCell(message || '-', 500),
      sanitizeSheetCell(source, 80),
    ];
    const sheetResult = await syncToGoogleSheet(rowValues, mobile, email);

    if (sheetResult.duplicateRef) {
      const dupMsg = `Your enquiry is already registered with mobile ${mobile} / email ${email}. Our team will contact you shortly.`;
      if (wantsJson) {
        return NextResponse.json({
          success: true,
          status: 'duplicate',
          referenceId: sheetResult.duplicateRef,
          title: 'Enquiry Already Received',
          message: dupMsg,
        });
      }
      return renderConfirmationHtml({
        status: 'duplicate',
        title: 'Enquiry Already Received',
        message: dupMsg,
        referenceId: sheetResult.duplicateRef,
      });
    }

    // 3. Persist or update MySQL backup table (guarantees zero data loss)
    let dbSaved = false;
    if (pool) {
      try {
        if (existingUnsyncedId) {
          await pool.query(
            `UPDATE launch_enquiries SET sheet_synced = ?, reference_id = ?, enquiry_category = ?, product_of_interest = ?, full_name = ?, company_or_clinic = ?, city_and_state = ?, message = ? WHERE id = ?`,
            [
              sheetResult.synced ? 1 : 0,
              refId,
              category,
              product,
              fullName,
              company || null,
              location,
              message || null,
              existingUnsyncedId,
            ]
          );
          dbSaved = true;
        } else {
          await pool.query(
            `INSERT INTO launch_enquiries
             (id, reference_id, enquiry_category, product_of_interest, full_name, company_or_clinic, mobile_number, email_address, city_and_state, message, source, sheet_synced)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              crypto.randomUUID(),
              refId,
              category,
              product,
              fullName,
              company || null,
              mobile,
              email,
              location,
              message || null,
              source,
              sheetResult.synced ? 1 : 0,
            ]
          );
          dbSaved = true;
        }
      } catch (dbInsertErr: any) {
        if (dbInsertErr?.code === 'ER_DUP_ENTRY') {
          const dupMsg = `Your enquiry is already registered with mobile ${mobile} / email ${email}.`;
          if (wantsJson) {
            return NextResponse.json({ success: true, status: 'duplicate', title: 'Enquiry Already Received', message: dupMsg });
          }
          return renderConfirmationHtml({ status: 'duplicate', title: 'Enquiry Already Received', message: dupMsg });
        }
        console.warn('[api/public/launch-enquiry] MySQL backup insert error:', dbInsertErr?.message);
      }
    }

    if (!sheetResult.synced && !dbSaved) {
      const errMsg = 'Unable to save enquiry right now. Please call +91-9555156156 or email support@kairaliproducts.com.';
      if (wantsJson) {
        return NextResponse.json({ success: false, status: 'error', error: errMsg }, { status: 500 });
      }
      return renderConfirmationHtml({ status: 'error', title: 'Temporary Issue', message: errMsg });
    }

    const okMsg = `Thank you, ${fullName}. Your ${category} enquiry for ${product} has been received successfully. Our business team will contact you within 1 business day.`;
    if (wantsJson) {
      return NextResponse.json({
        success: true,
        status: 'success',
        referenceId: refId,
        sheetSynced: sheetResult.synced,
        title: 'Thank You for Your Enquiry!',
        message: okMsg,
      });
    }
    return renderConfirmationHtml({
      status: 'success',
      title: 'Thank You for Your Enquiry!',
      message: okMsg,
      referenceId: refId,
    });
  } catch (err: any) {
    console.error('[api/public/launch-enquiry] Unexpected error:', err);
    const msg = 'Unable to process your enquiry right now. Please call +91-9555156156 or email support@kairaliproducts.com.';
    if (wantsJson) {
      return NextResponse.json({ success: false, status: 'error', error: msg }, { status: 500 });
    }
    return renderConfirmationHtml({ status: 'error', title: 'Something Went Wrong', message: msg });
  }
}

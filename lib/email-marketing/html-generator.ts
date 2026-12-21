export type EmailLayoutStyle = 'editorial' | 'newsletter' | 'b2b_trade' | 'festive_offer';

export interface GeneratedEmailCopy {
  subject: string;
  preheader: string;
  eyebrow: string;
  headline: string;
  intro: string;
  sectionTitle: string;
  sectionSubtitle: string;
  items: Array<{
    badge: string;
    title: string;
    tagline: string;
    description: string;
    bullets: string[];
  }>;
  calloutTitle: string;
  calloutText: string;
}

export interface EmailRenderOptions {
  layout: EmailLayoutStyle;
  ctaText: string;
  ctaUrl: string;
  includePriyaChat: boolean;
  includeConcernStrip: boolean;
  includeEnquiryBox: boolean;
}

function esc(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildFallbackCopy(input: {
  topic: string;
  highlights: string;
  audience: string;
  layout: EmailLayoutStyle;
}): GeneratedEmailCopy {
  const lines = input.highlights
    .split(/\n|•|-|\*/)
    .map((s) => s.trim())
    .filter((s) => s.length > 3);

  const parsedItems = (lines.length > 0 ? lines.slice(0, 4) : [
    'Classical Ayurvedic Formulations Crafted Since 1908',
    'High-Repeat Daily Wellness Essentials',
    'Direct Client, Clinical & Pan-India Trade Support',
  ]).map((line, idx) => {
    const parts = line.split(/[:—-]/);
    const title = (parts[0] || line).trim().slice(0, 64);
    const desc =
      parts.length > 1
        ? parts.slice(1).join(' — ').trim()
        : `Thoughtfully crafted by Kairali Ayurvedic Products to support ${input.topic.toLowerCase()} with authentic botanicals.`;
    return {
      badge: `0${idx + 1} · Kairali Highlight`,
      title,
      tagline: 'Rooted in Classical Ayurvedic Wisdom',
      description: desc,
      bullets: [
        'Formulated with time-honoured Ayurvedic botanicals',
        'Free from harmful chemicals and harsh additives',
        'Available for direct orders, clinics & trade partners',
      ],
    };
  });

  const eyebrowMap: Record<EmailLayoutStyle, string> = {
    editorial: 'Kairali Ayurvedic Showcase',
    newsletter: 'Monthly Ayurvedic Wellness Digest',
    b2b_trade: 'Trade & Institutional Brief',
    festive_offer: 'Special Seasonal Wellness Spotlight',
  };

  return {
    subject: `${input.topic} | Kairali Ayurvedic Products (Since 1908)`,
    preheader: `Discover Kairali's ${input.topic} — tailored for ${input.audience}.`,
    eyebrow: eyebrowMap[input.layout] || 'Kairali Ayurvedic Products',
    headline: input.topic,
    intro: `Warm greetings from Kairali Ayurvedic Products. As part of our ongoing commitment to bringing authentic Ayurvedic care into everyday life, we are delighted to share our curated highlight on ${input.topic} — tailored for ${input.audience}.`,
    sectionTitle:
      input.layout === 'b2b_trade'
        ? 'Key Portfolio & Partnership Highlights'
        : input.layout === 'newsletter'
          ? 'Inside This Edition'
          : 'Curated Highlights For You',
    sectionSubtitle: 'Ayurveda, carried forward since 1908 — crafted for everyday reliability.',
    items: parsedItems,
    calloutTitle: 'Partner or Order Directly With Kairali',
    calloutText:
      'Whether you are a Distributor, Stockist, Retailer, Ayurvedic Doctor, or Direct Client, our dedicated desk responds within 1 business day.',
  };
}

export function renderKairaliGeneratedEmailHtml(
  copy: GeneratedEmailCopy,
  opts: EmailRenderOptions
): string {
  const safeCtaUrl = /^https?:\/\//i.test(opts.ctaUrl)
    ? opts.ctaUrl
    : 'https://staging-kairali-crm.vercel.app/launch-enquiry';
  const safeCtaText = opts.ctaText?.trim() || 'Submit Enquiry →';

  const itemsHtml =
    opts.layout === 'newsletter'
      ? `
          <tr>
            <td class="section-pad" style="background-color:#FBF8F0; padding:12px 32px 26px 32px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                ${copy.items
                  .map(
                    (item, idx) => `
                <tr>
                  <td style="padding-bottom:16px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${idx % 2 === 0 ? '#FFFFFF' : '#F3F5EC'}; border:1px solid #DFD5BC; border-left:4px solid #C9A45C; border-radius:8px;">
                      <tr>
                        <td style="padding:20px 22px;">
                          <div style="font-family:Arial, Helvetica, sans-serif; font-size:10px; letter-spacing:1.6px; text-transform:uppercase; color:#7B5D20; font-weight:bold;">${esc(item.badge)}</div>
                          <h2 style="margin:6px 0 6px 0; font-family:Georgia, 'Times New Roman', serif; font-size:20px; line-height:26px; color:#0D2D20; font-weight:normal;">${esc(item.title)}</h2>
                          <p style="margin:0 0 10px 0; font-family:Arial, Helvetica, sans-serif; font-size:13px; line-height:21px; color:#343A32;">${esc(item.description)}</p>
                          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                            ${(item.bullets || [])
                              .slice(0, 3)
                              .map(
                                (b) =>
                                  `<tr><td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; line-height:19px; color:#535C50; padding-bottom:2px;"><span style="color:#0D2D20; font-weight:bold;">&#10003;</span> ${esc(b)}</td></tr>`
                              )
                              .join('')}
                          </table>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>`
                  )
                  .join('')}
              </table>
            </td>
          </tr>`
      : opts.layout === 'b2b_trade'
        ? `
          <tr>
            <td class="section-pad" style="background-color:#FBF8F0; padding:10px 32px 26px 32px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:18px; background-color:#0D2D20; border:1px solid #C9A45C; border-radius:8px;">
                <tr>
                  <td class="stack-col" width="33.33%" align="center" style="padding:16px 10px;">
                    <div style="font-family:Georgia, serif; font-size:22px; color:#C9A45C; font-weight:bold;">1908</div>
                    <div style="font-family:Arial, sans-serif; font-size:11px; color:#FFFFFF; margin-top:3px;">Ayurvedic Legacy</div>
                  </td>
                  <td class="stack-col" width="33.33%" align="center" style="padding:16px 10px; border-left:1px solid #1E4A37; border-right:1px solid #1E4A37;">
                    <div style="font-family:Georgia, serif; font-size:22px; color:#C9A45C; font-weight:bold;">Pan-India</div>
                    <div style="font-family:Arial, sans-serif; font-size:11px; color:#FFFFFF; margin-top:3px;">Trade &amp; Clinical Supply</div>
                  </td>
                  <td class="stack-col" width="33.33%" align="center" style="padding:16px 10px;">
                    <div style="font-family:Georgia, serif; font-size:22px; color:#C9A45C; font-weight:bold;">B2B Ready</div>
                    <div style="font-family:Arial, sans-serif; font-size:11px; color:#FFFFFF; margin-top:3px;">Bulk &amp; Margin Support</div>
                  </td>
                </tr>
              </table>
              ${copy.items
                .map(
                  (item, idx) => `
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:14px; background-color:${idx % 2 === 0 ? '#FFFFFF' : '#F3F5EC'}; border:1px solid #DFD5BC; border-radius:8px;">
                <tr>
                  <td style="padding:18px 22px;">
                    <div style="font-family:Arial, Helvetica, sans-serif; font-size:10px; letter-spacing:1.6px; text-transform:uppercase; color:#7B5D20; font-weight:bold;">${esc(item.badge)}</div>
                    <h2 style="margin:5px 0 4px 0; font-family:Georgia, serif; font-size:19px; color:#0D2D20; font-weight:normal;">${esc(item.title)}</h2>
                    <p style="margin:0 0 10px 0; font-family:Arial, Helvetica, sans-serif; font-size:13px; line-height:20px; color:#343A32;">${esc(item.description)}</p>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:12px;">
                      ${(item.bullets || [])
                        .slice(0, 3)
                        .map(
                          (b) =>
                            `<tr><td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; line-height:19px; color:#343A32;"><span style="color:#0D2D20; font-weight:bold;">&#10003;</span> ${esc(b)}</td></tr>`
                        )
                        .join('')}
                    </table>
                    <a href="${esc(safeCtaUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block; background-color:#C9A45C; color:#0D2D20; border:1px solid #B38D44; font-family:Arial, Helvetica, sans-serif; font-size:11px; font-weight:bold; text-decoration:none; padding:9px 18px; border-radius:5px; text-transform:uppercase; letter-spacing:0.5px;">Enquire for Trade Terms &rarr;</a>
                  </td>
                </tr>
              </table>`
                )
                .join('')}
            </td>
          </tr>`
        : `
          <tr>
            <td class="section-pad" style="background-color:#FBF8F0; padding:10px 32px 26px 32px;">
              ${
                opts.layout === 'festive_offer'
                  ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:18px; background-color:#FFFDF7; border:2px dashed #C9A45C; border-radius:10px;">
                      <tr>
                        <td align="center" style="padding:18px 22px;">
                          <div style="font-family:Arial, Helvetica, sans-serif; font-size:10px; letter-spacing:2px; text-transform:uppercase; color:#7B5D20; font-weight:bold;">Seasonal Wellness Highlight</div>
                          <div style="font-family:Georgia, serif; font-size:21px; color:#0D2D20; margin-top:4px;">${esc(copy.calloutTitle)}</div>
                          <div style="font-family:Arial, Helvetica, sans-serif; font-size:13px; line-height:20px; color:#535C50; margin-top:6px;">${esc(copy.calloutText)}</div>
                        </td>
                      </tr>
                    </table>`
                  : ''
              }
              ${copy.items
                .map(
                  (item, idx) => `
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:16px; background-color:${idx % 2 === 0 ? '#FFFFFF' : '#F3F5EC'}; border:1px solid #E2D9C5; border-top:3px solid #C9A45C; border-radius:8px;">
                <tr>
                  <td style="padding:22px 24px;">
                    <div style="font-family:Arial, Helvetica, sans-serif; font-size:10px; letter-spacing:1.6px; text-transform:uppercase; color:#7B5D20; font-weight:bold;">${esc(item.badge)}</div>
                    <h2 style="margin:6px 0 4px 0; font-family:Georgia, 'Times New Roman', serif; font-size:21px; line-height:27px; color:#0D2D20; font-weight:normal;">${esc(item.title)}</h2>
                    <div style="font-family:Georgia, serif; font-size:13px; font-style:italic; color:#535C50; margin-bottom:10px;">&ldquo;${esc(item.tagline)}&rdquo;</div>
                    <p style="margin:0 0 12px 0; font-family:Arial, Helvetica, sans-serif; font-size:13px; line-height:21px; color:#343A32;">${esc(item.description)}</p>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:14px;">
                      ${(item.bullets || [])
                        .slice(0, 3)
                        .map(
                          (b) =>
                            `<tr><td style="font-family:Arial, Helvetica, sans-serif; font-size:12px; line-height:20px; color:#343A32; padding-bottom:2px;"><span style="color:#0D2D20; font-weight:bold;">&#10003;</span> ${esc(b)}</td></tr>`
                        )
                        .join('')}
                    </table>
                    <a href="${esc(safeCtaUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block; background-color:#C9A45C; color:#0D2D20; border:1px solid #B38D44; font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:bold; text-decoration:none; padding:10px 22px; border-radius:5px; letter-spacing:0.6px; text-transform:uppercase;">${esc(safeCtaText)}</a>
                  </td>
                </tr>
              </table>`
                )
                .join('')}
            </td>
          </tr>`;

  const concernStripHtml = opts.includeConcernStrip
    ? `
          <tr>
            <td class="section-pad" style="background-color:#F6F1E5; padding:30px 28px 24px 28px; border-top:1px solid #E5DEC8;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" style="font-family:Arial, Helvetica, sans-serif; font-size:10px; letter-spacing:2px; text-transform:uppercase; color:#7B5D20; font-weight:bold; padding-bottom:6px;">Start With Your Need</td>
                </tr>
                <tr>
                  <td align="center" style="font-family:Georgia, 'Times New Roman', serif; font-size:23px; line-height:30px; color:#0D2D20; padding-bottom:18px;">What Would You Like to Support?</td>
                </tr>
              </table>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td class="stack-col" width="25%" align="center" valign="top" style="padding:0 6px 12px 6px;">
                    <a href="https://www.kairaliproducts.in/collections/diabetes" target="_blank" style="text-decoration:none; display:block;">
                      <img src="https://www.kairaliproducts.in/cdn/shop/t/123/assets/kp-in-home-r03-concern-01.webp" alt="Blood Sugar &amp; Metabolic Wellness" width="104" height="104" style="display:block; width:104px; height:104px; object-fit:cover; border-radius:50%; border:3px solid #E2D9C5; margin:0 auto 8px auto;" />
                      <div style="font-family:Georgia, serif; font-size:12px; line-height:17px; color:#0D2D20;">Blood Sugar &amp; Metabolic</div>
                    </a>
                  </td>
                  <td class="stack-col" width="25%" align="center" valign="top" style="padding:0 6px 12px 6px;">
                    <a href="https://www.kairaliproducts.in/collections/arthritis" target="_blank" style="text-decoration:none; display:block;">
                      <img src="https://www.kairaliproducts.in/cdn/shop/t/123/assets/kp-in-home-r03-concern-02.webp" alt="Joint &amp; Mobility Care" width="104" height="104" style="display:block; width:104px; height:104px; object-fit:cover; border-radius:50%; border:3px solid #E2D9C5; margin:0 auto 8px auto;" />
                      <div style="font-family:Georgia, serif; font-size:12px; line-height:17px; color:#0D2D20;">Joint &amp; Mobility Care</div>
                    </a>
                  </td>
                  <td class="stack-col" width="25%" align="center" valign="top" style="padding:0 6px 12px 6px;">
                    <a href="https://www.kairaliproducts.in/collections/obesity" target="_blank" style="text-decoration:none; display:block;">
                      <img src="https://www.kairaliproducts.in/cdn/shop/t/123/assets/kp-in-home-r03-concern-03.webp" alt="Weight Management" width="104" height="104" style="display:block; width:104px; height:104px; object-fit:cover; border-radius:50%; border:3px solid #E2D9C5; margin:0 auto 8px auto;" />
                      <div style="font-family:Georgia, serif; font-size:12px; line-height:17px; color:#0D2D20;">Weight Management</div>
                    </a>
                  </td>
                  <td class="stack-col" width="25%" align="center" valign="top" style="padding:0 6px 12px 6px;">
                    <a href="https://www.kairaliproducts.in/collections/men-sexual-health" target="_blank" style="text-decoration:none; display:block;">
                      <img src="https://www.kairaliproducts.in/cdn/shop/t/123/assets/kp-in-home-r03-concern-04.webp" alt="Ayurvedic Men's Wellness" width="104" height="104" style="display:block; width:104px; height:104px; object-fit:cover; border-radius:50%; border:3px solid #E2D9C5; margin:0 auto 8px auto;" />
                      <div style="font-family:Georgia, serif; font-size:12px; line-height:17px; color:#0D2D20;">Men&rsquo;s Wellness</div>
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>`
    : '';

  const priyaStripHtml = opts.includePriyaChat
    ? `
          <tr>
            <td style="background-color:#F6F1E5; padding:18px 28px 26px 28px; border-top:1px solid #DFD5BC;" align="center">
              <div style="font-family:Arial, Helvetica, sans-serif; font-size:10px; letter-spacing:2px; text-transform:uppercase; color:#7B5D20; font-weight:bold;">Instant Product &amp; Bulk Guidance</div>
              <div style="font-family:Georgia, 'Times New Roman', serif; font-size:19px; line-height:25px; color:#0D2D20; margin-top:4px;">Have a quick question? Chat live with Priya</div>
              <div style="font-family:Arial, Helvetica, sans-serif; font-size:12px; line-height:19px; color:#535C50; margin:4px 0 14px 0;">Ask about pack sizes, stock availability, bulk pricing, or contract manufacturing.</div>
              <a href="https://www.chatbase.co/chatbot-iframe/YY8Rms7pyDevUZ-TURCKc" target="_blank" rel="noopener noreferrer" style="display:inline-block; background-color:#C9A45C; color:#0D2D20; border:1px solid #B38D44; font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:bold; text-decoration:none; padding:11px 24px; border-radius:5px; letter-spacing:0.6px; text-transform:uppercase;">&#128172; Chat with Priya &rarr;</a>
            </td>
          </tr>`
    : '';

  const enquiryStripHtml = opts.includeEnquiryBox
    ? `
          <tr>
            <td class="section-pad" style="background-color:#FBF8F0; padding:30px 32px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#FFFFFF; border:1px solid #D9CFAF; border-top:4px solid #C9A45C; border-radius:8px;">
                <tr>
                  <td align="center" style="padding:26px 24px;">
                    <div style="font-family:Arial, Helvetica, sans-serif; font-size:10px; letter-spacing:2px; text-transform:uppercase; color:#7B5D20; font-weight:bold; padding-bottom:6px;">Direct Enquiry &amp; Partnership Desk</div>
                    <h2 style="margin:0 0 8px 0; font-family:Georgia, serif; font-size:22px; color:#0D2D20; font-weight:normal;">${esc(copy.calloutTitle)}</h2>
                    <p style="margin:0 0 18px 0; font-family:Arial, Helvetica, sans-serif; font-size:13px; line-height:21px; color:#535C50; max-width:500px;">${esc(copy.calloutText)}</p>
                    <a href="${esc(safeCtaUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block; background-color:#0D2D20; color:#FFFFFF; border:2px solid #C9A45C; font-family:Arial, Helvetica, sans-serif; font-size:13px; font-weight:bold; text-decoration:none; padding:13px 28px; border-radius:5px; letter-spacing:0.7px; text-transform:uppercase;">${esc(safeCtaText)}</a>
                    <div style="margin-top:14px; font-family:Arial, Helvetica, sans-serif; font-size:12px; color:#0D2D20; font-weight:bold;">
                      Helpline: +91-9555156156 &nbsp;|&nbsp; Email: <a href="mailto:support@kairaliproducts.com" style="color:#0D2D20; text-decoration:underline;">support@kairaliproducts.com</a>
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>`
    : '';

  return `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml" lang="en">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(copy.subject)}</title>
  <style type="text/css">
    body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
    img { border: 0; height: auto; line-height: 100%; outline: none; text-decoration: none; }
    body { margin: 0 !important; padding: 0 !important; width: 100% !important; background-color: #EFECE3; }
    @media only screen and (max-width: 680px) {
      .email-container { width: 100% !important; max-width: 100% !important; }
      .stack-col { display: block !important; width: 100% !important; box-sizing: border-box !important; }
      .hero-pad { padding: 30px 20px !important; }
      .section-pad { padding: 24px 18px !important; }
      .hero-title { font-size: 25px !important; line-height: 33px !important; }
    }
  </style>
</head>
<body style="margin:0; padding:0; background-color:#EFECE3; font-family:Arial, Helvetica, sans-serif; color:#343A32;">
  <div style="display:none; font-size:1px; color:#EFECE3; line-height:1px; max-height:0px; max-width:0px; opacity:0; overflow:hidden;">
    ${esc(copy.preheader)}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;
  </div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#EFECE3; margin:0; padding:0;">
    <tr>
      <td align="center" style="padding:18px 12px 36px 12px;">
        <!--[if mso]><table role="presentation" align="center" border="0" cellpadding="0" cellspacing="0" width="680"><tr><td width="680"><![endif]-->
        <table role="presentation" class="email-container" width="680" cellpadding="0" cellspacing="0" border="0" align="center" style="width:100%; max-width:680px; margin:0 auto; background-color:#FBF8F0; border:1px solid #DED8C8;">
          <tr>
            <td style="background-color:#F3EDE0; padding:11px 28px; border-bottom:1px solid #E2D9C5;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" style="font-family:Arial, Helvetica, sans-serif; font-size:11px; letter-spacing:1.4px; text-transform:uppercase; color:#7B5D20; font-weight:bold;">Ayurveda, Carried Forward Since 1908</td>
                  <td align="right" style="font-family:Arial, Helvetica, sans-serif; font-size:11px;"><a href="https://www.kairaliproducts.in/" target="_blank" style="color:#0D2D20; text-decoration:underline; font-weight:bold;">Visit Kairali Store</a></td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="hero-pad" align="center" style="background-color:#0D2D20; padding:40px 42px 36px 42px; border-bottom:3px solid #C9A45C;">
              <a href="https://www.kairaliproducts.in/" target="_blank" style="text-decoration:none; display:inline-block;">
                <img src="https://www.kairaliproducts.in/cdn/shop/files/Kppl.png?v=1758880757&amp;width=360" alt="Kairali Ayurvedic Products" width="142" style="display:block; width:142px; max-width:100%; height:auto; margin:0 auto; border:0;" />
              </a>
              <div style="margin-top:10px; font-family:Arial, Helvetica, sans-serif; font-size:10px; letter-spacing:2.8px; color:#C9A45C; text-transform:uppercase; font-weight:bold;">Health Through Ayurveda &middot; Since 1908</div>
              <table role="presentation" width="140" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:18px auto 18px auto;">
                <tr>
                  <td style="border-top:1px solid #C9A45C; font-size:1px; line-height:1px;" width="56">&nbsp;</td>
                  <td align="center" style="font-family:Georgia, serif; font-size:12px; color:#C9A45C; padding:0 8px;">&#10022;</td>
                  <td style="border-top:1px solid #C9A45C; font-size:1px; line-height:1px;" width="56">&nbsp;</td>
                </tr>
              </table>
              <div style="display:inline-block; border:1px solid #C9A45C; border-radius:20px; padding:5px 16px; font-family:Arial, Helvetica, sans-serif; font-size:10px; letter-spacing:1.8px; text-transform:uppercase; color:#E8D2A0; font-weight:bold; margin-bottom:14px;">${esc(copy.eyebrow)}</div>
              <h1 class="hero-title" style="margin:0 0 14px 0; font-family:Georgia, 'Times New Roman', serif; font-size:31px; line-height:40px; font-weight:normal; color:#FFFFFF; text-align:center;">${esc(copy.headline)}</h1>
              <p style="margin:0 0 26px 0; font-family:Arial, Helvetica, sans-serif; font-size:14px; line-height:23px; color:#DDE3C8; text-align:center; max-width:540px;">${esc(copy.intro)}</p>
              <a href="${esc(safeCtaUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block; background-color:#C9A45C; color:#0D2D20; font-family:Arial, Helvetica, sans-serif; font-size:13px; font-weight:bold; text-decoration:none; padding:13px 28px; border-radius:5px; letter-spacing:0.7px; text-transform:uppercase;">${esc(safeCtaText)}</a>
            </td>
          </tr>
          <tr>
            <td style="background-color:#FBF8F0; padding:30px 32px 10px 32px;" align="center">
              <h2 style="margin:0 0 6px 0; font-family:Georgia, 'Times New Roman', serif; font-size:24px; line-height:31px; color:#0D2D20; font-weight:normal;">${esc(copy.sectionTitle)}</h2>
              <p style="margin:0; font-family:Arial, Helvetica, sans-serif; font-size:13px; line-height:21px; color:#535C50;">${esc(copy.sectionSubtitle)}</p>
            </td>
          </tr>
          ${itemsHtml}
          ${concernStripHtml}
          ${priyaStripHtml}
          ${enquiryStripHtml}
          <tr>
            <td style="background-color:#092017; padding:28px 32px 24px 32px; color:#DDE3C8;" align="center">
              <a href="https://www.kairaliproducts.in/" target="_blank" style="text-decoration:none; display:inline-block; margin-bottom:8px;">
                <img src="https://www.kairaliproducts.in/cdn/shop/files/Kppl.png?v=1758880757&amp;width=360" alt="Kairali Ayurvedic Products" width="112" style="display:block; width:112px; height:auto; margin:0 auto; border:0;" />
              </a>
              <div style="font-family:Arial, Helvetica, sans-serif; font-size:10px; letter-spacing:2px; color:#C9A45C; text-transform:uppercase; padding-bottom:12px;">Ayurveda, Carried Forward Since 1908</div>
              <div style="font-family:Arial, Helvetica, sans-serif; font-size:12px; line-height:19px; color:#C7D0C2; padding-bottom:12px;">
                <strong style="color:#FFFFFF;">Kairali Ayurvedic Products Pvt. Ltd.</strong><br />
                121/1-A1, Karatupalayam Village, Samathur, Pollachi &ndash; 642 123, Tamil Nadu, India<br />
                Website: <a href="https://www.kairaliproducts.in" target="_blank" style="color:#C9A45C; text-decoration:none;">www.kairaliproducts.in</a> &middot; Tel: +91-9555156156
              </div>
              <div style="font-family:Arial, Helvetica, sans-serif; font-size:11px; line-height:17px; color:#9BA898; border-top:1px solid #1A3A2B; padding-top:12px;">
                &copy; 2026 Kairali Ayurvedic Products Pvt. Ltd. All rights reserved.<br />
                <a href="{{unsubscribe_url}}" style="color:#C9A45C; text-decoration:underline;">Unsubscribe</a> &nbsp;|&nbsp; <a href="{{preferences_url}}" style="color:#C9A45C; text-decoration:underline;">Manage Email Preferences</a>
              </div>
            </td>
          </tr>
        </table>
        <!--[if mso]></td></tr></table><![endif]-->
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['playwright-core', '@sparticuz/chromium', 'mailparser', 'sanitize-html'],
  outputFileTracingIncludes: {
    '/api/trigger-monitor/connector': ['./docs/trigger-monitor/connector.gs'],
    '/sales/reports/email-trigger-config': ['./docs/email-trigger-config/*.html', './docs/email-trigger-config/*.js'],
    '/settings/automation/email-triggers': ['./docs/email-trigger-config/*.html', './docs/email-trigger-config/*.js'],
    '/api/daily-sales-report-alert': ['./data/daily-sales-report/*.json'],
    '/api/email/templates/export-jpg': [
      './node_modules/playwright-core/browsers.json',
      './node_modules/playwright-core/package.json',
      './node_modules/@sparticuz/chromium/bin/**',
    ],
    '/api/email/templates/export-pdf': [
      './node_modules/playwright-core/browsers.json',
      './node_modules/playwright-core/package.json',
      './node_modules/@sparticuz/chromium/bin/**',
    ],
  },
  eslint: { ignoreDuringBuilds: true },
  typescript: { ignoreBuildErrors: true },
  images: {
    unoptimized: true,
  },

  allowedDevOrigins: [
    'localhost',
    '127.0.0.1',
    '192.168.3.58',
  ],

  // ── Increase body size limit for all API routes (App Router) ──────────────
  // Note: config.api.bodyParser only works in Pages Router (/pages/api)
  // For App Router, use this experimental config for Server Actions,
  // and handle large bodies via streaming (req.arrayBuffer / req.text)
  experimental: {
    serverActions: {
      bodySizeLimit: '50mb',  // for any Server Actions
    },
  },

  // Do not add wildcard CORS to authenticated CRM APIs. Meeting uploads now go
  // through session-authenticated route handlers, and direct browser uploads to
  // Google Drive depend on Google's own CORS policy rather than exposing CRM API
  // responses to every origin.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()' },
          { key: 'Content-Security-Policy-Report-Only', value: "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; img-src 'self' data: blob: https:; media-src 'self' blob: https:; connect-src 'self' https: wss:; script-src 'self' 'unsafe-inline' 'unsafe-eval' https:; style-src 'self' 'unsafe-inline' https:; font-src 'self' data: https:" },
          ...(process.env.NODE_ENV === 'production'
            ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]
            : []),
        ],
      },
      {
        // The React order form is embedded by the authenticated CRM page on
        // this same origin. Keep cross-origin framing blocked.
        source: '/new-order-fms/primary-order-form/app/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Content-Security-Policy-Report-Only', value: "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'self'; img-src 'self' data: blob: https:; media-src 'self' blob: https:; connect-src 'self' https: wss:; script-src 'self' 'unsafe-inline' 'unsafe-eval' https:; style-src 'self' 'unsafe-inline' https:; font-src 'self' data: https:" },
        ],
      },
    ]
  },
}

export default nextConfig

/** Only known report identifiers can select a renderer; URLs/HTML are never accepted as templates. */
export const emailReportTemplates = {
  'client-assigned-doctor-report': { name: 'Client Assigned to Doctor Reports', path: '/api/doctor-assignment-preview' },
  'trigger-health-digest': { name: 'Daily Trigger Health & Failure Alert', path: '/settings/automation/trigger-management' },
  'daily-sales-report': { name: 'Daily Sales Report Alert', path: '/sales/reports/daily-alert' },
  'ktahv-daily-sales-report': { name: 'KTAHV Monthly Sales Report – Daily Progress', path: '/sales/reports/ktahv-daily-sales' },
  'marketing-daily-report': { name: 'Marketing Daily Report', path: '/marketing-daily-report' },
  'sales-call-audit': { name: 'Daily Call Audit Pass/Fail Report Email Template', path: '/sales-call-audit/email-template' },
  'ktahv-crr-process-report-alert': { name: 'KTAHV CRR Process Report Alert', path: '/ktahv-crr-process-report-alert' },
  'kserve-lead-lost-alert': { name: 'KServe Lead Lost Alert', path: '/voicecall/kserve-lead-lost' },
  'dialshree-lead-lost-alert': { name: 'DialShree Lead Lost Alert', path: '/dialShree/lead-lost' },
  'booking-pi-review-alert': { name: 'Booking PI Review Alert', path: '/fms/booking-pi-review-tracker' },
  'morning-lead-allocation': { name: 'Morning Lead Allocation Alert', path: '/morning-lead-allocation' },
  'ktahv-pending-aging-alert': { name: 'KTAHV Pending Stage Aging Alert', path: '/fms/bookings/pending-aging' },
  'riya-sharma-ai-report': { name: 'KTAHV - Riya Sharma AI | Daily Data Analysis Report', path: '/riya-sharma/email-template' },
  'website-enquiry-alert': { name: 'Website Lead & Online PPC Enquiry Alert', path: '/api/website-enquiry-alert-preview' },
  'kserve-daily-call-audit-feedback-alert': { name: 'Kserve Daily call Audit Feedback Alert', path: '/api/kserve-feedback-alert-preview' },
  'ai-chat-weekly-report': { name: 'AI Chat Weekly Consolidated Report', path: '/ai-chat-reports' },
  'lead-lost-actual-alert': { name: 'Lead Lost Monitor — Daily Actual Lost Alert', path: '/api/lead-lost-actual-alert-preview' },
  'ktahv-weekly-booking-audit': { name: 'KTAHV Weekly Booking Audit Report', path: '/fms/bookings/team/weekly-audit' },
} as const
export type EmailReportId = keyof typeof emailReportTemplates
/** Names this report was saved under before it was renamed; still accepted and shown under the current name. */
export const legacyTemplateNames: Record<string, EmailReportId> = {
  'Daily HR Email Template': 'sales-call-audit',
  'Sales Call Audit Report': 'sales-call-audit',
  'KTAHV Daily Sales Report': 'ktahv-daily-sales-report',
  'Riya Sharma AI Report': 'riya-sharma-ai-report',
  'Riya Sharma AI Daily Report': 'riya-sharma-ai-report',
  'Online PPC Enquiry Alert': 'website-enquiry-alert',
  'Website Enquiry Alert': 'website-enquiry-alert',
  'Website Lead Alert': 'website-enquiry-alert',
  'AI Chat Weekly Report': 'ai-chat-weekly-report',
  'AI Chat Reports': 'ai-chat-weekly-report',
}
export function canonicalTemplateName(name: string) {
  const id = Object.hasOwn(legacyTemplateNames, name) ? legacyTemplateNames[name] : undefined
  return id ? emailReportTemplates[id].name : name
}
export function emailConfigHref(id: EmailReportId, scope: string, date: string) {
  return '/settings/automation/email-triggers?' + new URLSearchParams({ report: id, scope, date })
}

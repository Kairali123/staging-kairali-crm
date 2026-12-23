import { randomUUID } from 'node:crypto'
import { emailReportTemplates } from '../email-report-template'
import type { State } from './store'
import { localDay } from './schedule'

export const WEEKLY_BOOKING_AUDIT_REPORT_ID = 'ktahv-weekly-booking-audit' as const

/**
 * Seeds the weekly audit trigger PAUSED with no recipients: nothing is sent until the owner
 * sets recipients and activates it from Email Triggers.
 */
export function seedWeeklyBookingAuditTrigger(state: State, now = new Date()): boolean {
  if (
    state.triggers.some((t) => t.reportId === WEEKLY_BOOKING_AUDIT_REPORT_ID) ||
    state.seedSuppressed?.includes(WEEKLY_BOOKING_AUDIT_REPORT_ID) ||
    state.triggers.length >= 100
  ) {
    return false
  }
  const templateName = emailReportTemplates[WEEKLY_BOOKING_AUDIT_REPORT_ID].name
  state.triggers.push({
    id: randomUUID(),
    revision: 1,
    name: `${templateName} · Weekly (Monday)`,
    reportId: WEEKLY_BOOKING_AUDIT_REPORT_ID,
    source: templateName,
    template: templateName,
    department: 'Sales',
    company: 'KTAHV',
    to: '',
    cc: '',
    bcc: '',
    subject: 'KTAHV Weekly Booking Audit — Invoice Discrepancies, Cancellations & Approvals | {{report_date}}',
    body: '',
    bodyType: 'Full report in email body',
    intro: 'Dear Team,\n\nPlease find the weekly KTAHV booking audit for the last 7 days.',
    closing: 'Regards,\nKairali CRM Automation',
    period: 'Yesterday',
    reportDetail: 'Full report',
    status: 'Paused',
    frequency: 'Weekly',
    time: '09:30',
    custom: '09:30',
    interval: '6',
    weekday: 'Monday',
    monthday: '1',
    timezone: 'Asia/Kolkata',
    start: localDay(now.getTime(), 'Asia/Kolkata'),
    end: '',
    attachment: 'None',
    mode: 'Same email to all recipients',
    condition: 'Always send',
    retry: 'No retries',
    missed: 'Skip missed run',
    replyTo: '',
    owner: 'system',
    updatedAt: now.toISOString(),
    nextRun: null,
    lastResult: '—',
  })
  return true
}

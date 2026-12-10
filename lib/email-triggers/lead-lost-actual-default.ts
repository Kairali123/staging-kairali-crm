import { randomUUID } from 'node:crypto'
import { emailReportTemplates } from '../email-report-template'
import type { State } from './store'
import { localDay, nextRun } from './schedule'

export const LEAD_LOST_ACTUAL_REPORT_ID = 'lead-lost-actual-alert' as const

export function seedLeadLostActualTrigger(state: State, now = new Date()): boolean {
  if (
    state.triggers.some((t) => t.reportId === LEAD_LOST_ACTUAL_REPORT_ID) ||
    state.seedSuppressed?.includes(LEAD_LOST_ACTUAL_REPORT_ID) ||
    state.triggers.length >= 100
  ) {
    return false
  }

  const name = emailReportTemplates[LEAD_LOST_ACTUAL_REPORT_ID].name
  const startDay = localDay(now.getTime(), 'Asia/Kolkata')
  const scheduleCfg = {
    frequency: 'Hourly' as const,
    time: '09:00',
    custom: '09:00',
    interval: '1',
    weekday: 'Monday' as const,
    monthday: '1' as const,
    timezone: 'Asia/Kolkata' as const,
    start: startDay,
    end: '',
  }

  state.triggers.push({
    id: randomUUID(),
    revision: 1,
    name,
    reportId: LEAD_LOST_ACTUAL_REPORT_ID,
    source: name,
    template: name,
    department: 'IT',
    company: 'All companies',
    to: 'sysadmin@kairali.com',
    cc: '',
    bcc: '',
    subject: '[Lead Lost Alert] {{report_date}} — {{actual_lost_count}} Actual Lost ({{lost_sources}})',
    body: '',
    bodyType: 'Full report in email body',
    intro:
      'Dear Team,\n\nActual Lost leads have been detected on Lead Lost Monitor. Please check the affected company and source(s) below and fix the broken sync/trigger.',
    closing: 'Regards,\nKairali CRM Automation',
    period: 'Today',
    reportDetail: 'Full report',
    status: 'Active',
    ...scheduleCfg,
    attachment: 'None',
    mode: 'Same email to all recipients',
    condition: 'Only when data is available',
    retry: 'No retries',
    missed: 'Skip missed run',
    replyTo: 'sysadmin@kairali.com',
    owner: 'system',
    updatedAt: now.toISOString(),
    nextRun: nextRun(scheduleCfg, now.getTime()),
    lastResult: '—',
  })

  return true
}

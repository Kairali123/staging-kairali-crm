import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'node:crypto'
import { getSessionUser } from '@/lib/authz'
import { marketingMailConfig } from '@/lib/marketing-report-email'
import { triggerSchema } from '@/lib/email-triggers/schema'
import { readState, transaction } from '@/lib/email-triggers/store'
import { removeTrigger, auditSeedSuppressed, TriggerDeleteError } from '@/lib/email-triggers/delete'
import { nextRun } from '@/lib/email-triggers/schedule'
import { emailReportTemplates, canonicalTemplateName } from '@/lib/email-report-template'
import { seedDoctorAssignmentDraft } from '@/lib/email-triggers/doctor-assignment-default'
import { seedTriggerHealthDraft } from '@/lib/email-triggers/trigger-health-default'
import { seedKserveFeedbackTrigger, KSERVE_FEEDBACK_REPORT_ID } from '@/lib/email-triggers/kserve-feedback-default'
import { seedAiChatWeeklyTrigger, AI_CHAT_WEEKLY_REPORT_ID } from '@/lib/email-triggers/ai-chat-weekly-default'
import { seedLeadLostActualTrigger, LEAD_LOST_ACTUAL_REPORT_ID } from '@/lib/email-triggers/lead-lost-actual-default'
import { seedWeeklyBookingAuditTrigger, WEEKLY_BOOKING_AUDIT_REPORT_ID } from '@/lib/email-triggers/weekly-booking-audit-default'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const headers = { 'Cache-Control': 'private, no-store' }

function authorized(req: NextRequest) {
  const u = getSessionUser(req)
  if (!u) return null
  const r = String(u.role || '').trim().toLowerCase()
  return (r === 'super_admin' || r === 'super admin') ? u : null
}

function isWorkerReady(heartbeat?: string): boolean {
  if (process.env.NODE_ENV !== 'production') return true
  if (process.env.VERCEL) {
    // In hosted environment, Vercel Cron is configured via CRON_SECRET.
    // Or if a heartbeat occurred within the past 24 hours.
    if (process.env.CRON_SECRET) return true
    return Boolean(heartbeat && Date.now() - Date.parse(heartbeat) < 24 * 60 * 60 * 1000)
  }
  // Local/server environment: if heartbeat ticked within 24 hours or worker is running
  return Boolean(heartbeat && Date.now() - Date.parse(heartbeat) < 24 * 60 * 60 * 1000)
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: 'Administrator access required' }, { status: 403, headers })
  try {
    let state = await readState()
    if (!state.triggers.some(t => t.reportId === 'trigger-health-digest') && !state.seedSuppressed?.includes('trigger-health-digest') && state.triggers.length < 100) {
      state = await transaction(s => { seedTriggerHealthDraft(s); return s })
    }
    if (!state.triggers.some(t => t.reportId === 'sales-call-audit') && !auditSeedSuppressed(state)) {
      try {
        state = await transaction(s => {
          if (!s.triggers.some(t => t.reportId === 'sales-call-audit')) {
            const now = Date.now()
            s.triggers.push({
              id: randomUUID(),
              revision: 1,
              name: emailReportTemplates['sales-call-audit'].name,
              reportId: 'sales-call-audit',
              source: emailReportTemplates['sales-call-audit'].name,
              template: emailReportTemplates['sales-call-audit'].name,
              department: 'HR',
              company: 'All companies',
              to: 'ho.hr@kairali.com',
              cc: '',
              bcc: '',
              subject: '[Daily HR Quality Audit Report] - Agent-wise Call Audit ({{report_date}})',
              body: 'Hi HR Team,\n\nPlease find below the daily call audit outcome. Employees marked FAIL require a half-day attendance adjustment for the audit date ({{report_date}}), subject to final HR verification.\n\nRegards,\nIT Audit Team',
              bodyType: 'Full report in email body',
              intro: '',
              closing: '',
              period: 'Yesterday',
              reportDetail: 'Full report',
              status: 'Active',
              frequency: 'Daily',
              time: '09:00',
              custom: '09:00, 13:30, 18:00',
              interval: '6',
              weekday: 'Monday',
              monthday: '1',
              timezone: 'Asia/Kolkata',
              start: new Date(now).toISOString().slice(0, 10),
              end: '',
              attachment: 'None',
              mode: 'Same email to all recipients',
              condition: 'Only when data is available',
              retry: 'No retries',
              missed: 'Skip missed run',
              replyTo: '',
              owner: 'system',
              updatedAt: new Date(now).toISOString(),
              nextRun: nextRun({
                frequency: 'Daily',
                time: '09:00',
                custom: '09:00, 13:30, 18:00',
                interval: '6',
                weekday: 'Monday',
                monthday: '1',
                timezone: 'Asia/Kolkata',
                start: new Date(now).toISOString().slice(0, 10),
                end: '',
              } as any, now),
              lastResult: '—',
            })
          }
          return s
        })
      } catch (err) {
        console.warn('[email-trigger-config] Auto-seed sales-call-audit skipped:', err)
      }
    }
    // Auto-seed: Booking PI Review Alert (daily 18:30 IST) if not yet present
    if (!state.triggers.some(t => t.reportId === 'booking-pi-review-alert') && !auditSeedSuppressed(state)) {
      try {
        state = await transaction(s => {
          if (!s.triggers.some(t => t.reportId === 'booking-pi-review-alert')) {
            const now2 = Date.now()
            s.triggers.push({
              id: randomUUID(),
              revision: 1,
              name: emailReportTemplates['booking-pi-review-alert'].name,
              reportId: 'booking-pi-review-alert',
              source: emailReportTemplates['booking-pi-review-alert'].name,
              template: emailReportTemplates['booking-pi-review-alert'].name,
              department: 'Accounts',
              company: 'All companies',
              to: '',
              cc: '',
              bcc: '',
              subject: '[PI Review Alert] Booking PI Review Status — {{report_date}}',
              body: '',
              bodyType: 'Full report in email body',
              intro: '',
              closing: '',
              period: 'Today',
              reportDetail: 'Full report',
              status: 'Draft',
              frequency: 'Daily',
              time: '18:30',
              custom: '18:30',
              interval: '6',
              weekday: 'Monday',
              monthday: '1',
              timezone: 'Asia/Kolkata',
              start: new Date(now2).toISOString().slice(0, 10),
              end: '',
              attachment: 'None',
              mode: 'Same email to all recipients',
              condition: 'Always send',
              retry: 'No retries',
              missed: 'Skip missed run',
              replyTo: '',
              owner: 'system',
              updatedAt: new Date(now2).toISOString(),
              nextRun: nextRun({
                frequency: 'Daily',
                time: '18:30',
                custom: '18:30',
                interval: '6',
                weekday: 'Monday',
                monthday: '1',
                timezone: 'Asia/Kolkata',
                start: new Date(now2).toISOString().slice(0, 10),
                end: '',
              } as any, now2),
              lastResult: '—',
            })
          }
          return s
        })
      } catch (err) {
        console.warn('[email-trigger-config] Auto-seed booking-pi-review-alert skipped:', err)
      }
    }
    // Auto-seed: Morning Lead Allocation Alert (daily 11:00 IST) if not yet present
    if (!state.triggers.some(t => t.reportId === 'morning-lead-allocation') && !auditSeedSuppressed(state)) {
      try {
        state = await transaction(s => {
          if (!s.triggers.some(t => t.reportId === 'morning-lead-allocation')) {
            const now3 = Date.now()
            s.triggers.push({
              id: randomUUID(),
              revision: 1,
              name: emailReportTemplates['morning-lead-allocation'].name,
              reportId: 'morning-lead-allocation',
              source: emailReportTemplates['morning-lead-allocation'].name,
              template: emailReportTemplates['morning-lead-allocation'].name,
              department: 'Sales',
              company: 'All companies',
              to: '',
              cc: '',
              bcc: '',
              subject: '[Morning Allocation] Lead Assignment Snapshot — {{report_date}}',
              body: '',
              bodyType: 'Full report in email body',
              intro: '',
              closing: '',
              period: 'Today',
              reportDetail: 'Full report',
              status: 'Draft',
              frequency: 'Daily',
              time: '11:00',
              custom: '11:00',
              interval: '6',
              weekday: 'Monday',
              monthday: '1',
              timezone: 'Asia/Kolkata',
              start: new Date(now3).toISOString().slice(0, 10),
              end: '',
              attachment: 'None',
              mode: 'Same email to all recipients',
              condition: 'Always send',
              retry: 'No retries',
              missed: 'Skip missed run',
              replyTo: '',
              owner: 'system',
              updatedAt: new Date(now3).toISOString(),
              nextRun: nextRun({
                frequency: 'Daily',
                time: '11:00',
                custom: '11:00',
                interval: '6',
                weekday: 'Monday',
                monthday: '1',
                timezone: 'Asia/Kolkata',
                start: new Date(now3).toISOString().slice(0, 10),
                end: '',
              } as any, now3),
              lastResult: '—',
            })
          }
          return s
        })
      } catch (err) {
        console.warn('[email-trigger-config] Auto-seed morning-lead-allocation skipped:', err)
      }
    }
    // Auto-seed or update: KTAHV Monthly Sales Report – Daily Progress (daily 10:45 IST)
    if (!state.seedSuppressed?.includes('ktahv-daily-sales-report')) {
      try {
        state = await transaction(s => {
          const existing = s.triggers.find(t => t.reportId === 'ktahv-daily-sales-report')
          if (existing) {
            if (existing.name === 'KTAHV Daily Sales Report') {
              existing.name = emailReportTemplates['ktahv-daily-sales-report'].name
              existing.source = emailReportTemplates['ktahv-daily-sales-report'].name
              existing.template = emailReportTemplates['ktahv-daily-sales-report'].name
              if (existing.subject.includes('KTAHV Daily Sales Report')) {
                existing.subject = existing.subject.replace('KTAHV Daily Sales Report', 'KTAHV Monthly Sales Report – Daily Progress')
              }
              if (existing.intro && existing.intro.includes('KTAHV Daily Sales Report')) {
                existing.intro = existing.intro.replace('KTAHV Daily Sales Report', 'KTAHV Monthly Sales Report – Daily Progress')
              }
            }
          } else {
            const now4 = Date.now()
            s.triggers.push({
              id: randomUUID(),
              revision: 1,
              name: 'KTAHV Monthly Sales Report – Daily Progress',
              reportId: 'ktahv-daily-sales-report',
              source: emailReportTemplates['ktahv-daily-sales-report'].name,
              template: emailReportTemplates['ktahv-daily-sales-report'].name,
              department: 'Sales',
              company: 'KTAHV',
              to: 'sales.ho@kairali.com, srsales@kairali.com, info@kairali.com, webmaster@kairali.com, ose@kairali.com, outreach@kairali.com, fom@kairali.com, fo@kairali.com, gm.hv@kairali.com, director@kairali.com, marketing@kairali.com, ho.mkt@kairali.com, mkt@kairali.com, seo@kairali.com, ho.accounts@kairali.com, kvr@kairali.com, digital@kairali.com',
              cc: '',
              bcc: '',
              subject: 'KTAHV Monthly Sales Report – Daily Progress | {{report_date}} | {{company_name}}',
              body: '',
              bodyType: 'Full report in email body',
              intro: 'Dear Team,\n\nPlease find the KTAHV Monthly Sales Report – Daily Progress below.',
              closing: 'Regards,\nKairali Group',
              period: 'Yesterday',
              reportDetail: 'Full report',
              status: 'Active',
              frequency: 'Daily',
              time: '10:45',
              custom: '10:45',
              interval: '6',
              weekday: 'Monday',
              monthday: '1',
              timezone: 'Asia/Kolkata',
              start: new Date(now4).toISOString().slice(0, 10),
              end: '',
              attachment: 'None',
              mode: 'Same email to all recipients',
              condition: 'Only when data is available',
              retry: 'No retries',
              missed: 'Skip missed run',
              replyTo: 'sysadmin@kairali.com',
              owner: 'system',
              updatedAt: new Date(now4).toISOString(),
              nextRun: nextRun({
                frequency: 'Daily',
                time: '10:45',
                custom: '10:45',
                interval: '6',
                weekday: 'Monday',
                monthday: '1',
                timezone: 'Asia/Kolkata',
                start: new Date(now4).toISOString().slice(0, 10),
                end: '',
              } as any, now4),
              lastResult: '—',
            })
          }
          return s
        })
      } catch (err) {
        console.warn('[email-trigger-config] Auto-seed KTAHV ktahv-daily-sales-report skipped:', err)
      }
    }
    // Auto-seed: KTAHV - Riya Sharma AI | Daily Data Analysis Report (daily 08:30 IST)
    if (!state.triggers.some(t => t.reportId === 'riya-sharma-ai-report') && !state.seedSuppressed?.includes('riya-sharma-ai-report')) {
      try {
        state = await transaction(s => {
          if (!s.triggers.some(t => t.reportId === 'riya-sharma-ai-report')) {
            const now5 = Date.now()
            s.triggers.push({
              id: randomUUID(),
              revision: 1,
              name: 'KTAHV - Riya Sharma AI | Daily Data Analysis Report',
              reportId: 'riya-sharma-ai-report',
              source: emailReportTemplates['riya-sharma-ai-report'].name,
              template: emailReportTemplates['riya-sharma-ai-report'].name,
              department: 'Guest Relations',
              company: 'KTAHV',
              to: 'gm.hv@kairali.com, director@kairali.com, dme@kairali.com, sysadmin@kairali.com',
              cc: '',
              bcc: '',
              subject: 'KTAHV - Riya Sharma AI | Daily Data Analysis Report | {{report_date}}',
              body: '',
              bodyType: 'Full report in email body',
              intro: 'Dear Team,\n\nPlease find attached the Report Analysis Data Sheet for Riya Sharma AI under KTAHV. The report includes key insights, trends, and performance metrics for your review.',
              closing: 'This is an automated email—please do not reply. If you have any questions or require further assistance, kindly contact [IT Team].\n\nBest regards,\nIT Team',
              period: 'Today',
              reportDetail: 'Full report',
              status: 'Active',
              frequency: 'Daily',
              time: '08:30',
              custom: '08:30',
              interval: '6',
              weekday: 'Monday',
              monthday: '1',
              timezone: 'Asia/Kolkata',
              start: new Date(now5).toISOString().slice(0, 10),
              end: '',
              attachment: 'None',
              mode: 'Same email to all recipients',
              condition: 'Always send',
              retry: 'No retries',
              missed: 'Skip missed run',
              replyTo: 'sysadmin@kairali.com',
              owner: 'system',
              updatedAt: new Date(now5).toISOString(),
              nextRun: nextRun({
                frequency: 'Daily',
                time: '08:30',
                custom: '08:30',
                interval: '6',
                weekday: 'Monday',
                monthday: '1',
                timezone: 'Asia/Kolkata',
                start: new Date(now5).toISOString().slice(0, 10),
                end: '',
              } as any, now5),
              lastResult: '—',
            })
          }
          return s
        })
      } catch (err) {
        console.warn('[email-trigger-config] Auto-seed riya-sharma-ai-report skipped:', err)
      }
    }
    if (!state.triggers.some(t => t.reportId === 'client-assigned-doctor-report') && !state.seedSuppressed?.includes('client-assigned-doctor-report') && state.triggers.length < 100) {
      state = await transaction(s => { seedDoctorAssignmentDraft(s); return s })
    }
    if (!state.triggers.some(t => t.reportId === KSERVE_FEEDBACK_REPORT_ID) && !state.seedSuppressed?.includes(KSERVE_FEEDBACK_REPORT_ID) && state.triggers.length < 100) {
      state = await transaction(s => { seedKserveFeedbackTrigger(s); return s })
    }
    if (!state.triggers.some(t => t.reportId === AI_CHAT_WEEKLY_REPORT_ID) && !state.seedSuppressed?.includes(AI_CHAT_WEEKLY_REPORT_ID) && state.triggers.length < 100) {
      state = await transaction(s => { seedAiChatWeeklyTrigger(s); return s })
    }
    if (!state.triggers.some(t => t.reportId === LEAD_LOST_ACTUAL_REPORT_ID) && !state.seedSuppressed?.includes(LEAD_LOST_ACTUAL_REPORT_ID) && state.triggers.length < 100) {
      state = await transaction(s => { seedLeadLostActualTrigger(s); return s })
    }
    if (!state.triggers.some(t => t.reportId === WEEKLY_BOOKING_AUDIT_REPORT_ID) && !state.seedSuppressed?.includes(WEEKLY_BOOKING_AUDIT_REPORT_ID) && state.triggers.length < 100) {
      state = await transaction(s => { seedWeeklyBookingAuditTrigger(s); return s })
    }
    if (!process.env.VERCEL) {
      try {
        const { ensureEmailSchedulerRunning } = await import('@/lib/email-triggers/scheduler-service')
        ensureEmailSchedulerRunning()
      } catch (err) {
        console.warn('[email-trigger-config] Scheduler service start skipped:', err)
      }
    }
    // Triggers saved under a previous template name are shown under the current one.
    const triggers = state.triggers.map(t => ({ ...t, source: canonicalTemplateName(t.source) as typeof t.source, template: canonicalTemplateName(t.template) }))
    return NextResponse.json({
      ...state,
      triggers,
      smtpReady: marketingMailConfig().configured,
      workerReady: isWorkerReady(state.heartbeat),
      sender: marketingMailConfig().user || '',
    }, { headers })
  } catch {
    return NextResponse.json({ error: 'Persistent storage unavailable on this server' }, { status: 503, headers })
  }
}

export async function POST(req: NextRequest) {
  const user = authorized(req)
  if (!user) return NextResponse.json({ error: 'Administrator access required' }, { status: 403, headers })
  if (req.headers.get('origin') !== req.nextUrl.origin) return NextResponse.json({ error: 'Invalid origin' }, { status: 403, headers })

  try {
    const raw = await req.text()
    if (raw.length > 35000) return NextResponse.json({ error: 'Configuration too large' }, { status: 413, headers })
    const parsed = triggerSchema.safeParse(JSON.parse(raw))
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues.map(x => x.message).join('; ') }, { status: 400, headers })
    const input = parsed.data

    const saved = await transaction(s => {
      const previous = input.id ? s.triggers.find(x => x.id === input.id) : undefined
      if (input.id && (!previous || (input.revision !== undefined && input.revision !== previous.revision))) {
        throw Error('Configuration changed. Reload before saving.')
      }
      if (input.status === 'Active' && (!marketingMailConfig().configured || !isWorkerReady(s.heartbeat))) {
        throw Error('SMTP and background worker must be ready before activating')
      }
      if (input.reportId === 'client-assigned-doctor-report' && input.status === 'Active' && s.triggers.some(t => t.id !== input.id && t.reportId === input.reportId && t.status === 'Active')) throw Error('A doctor assignment trigger is already active')
      if (s.triggers.length >= 100 && !previous) throw Error('Maximum 100 triggers')
      const item = {
        ...input,
        id: previous?.id || randomUUID(),
        revision: (previous?.revision || 0) + 1,
        owner: String(user.id),
        updatedAt: new Date().toISOString(),
        nextRun: input.status === 'Active' ? nextRun(input, Date.now()) : null,
        lastResult: previous?.lastResult || '—',
      }
      s.triggers = previous ? s.triggers.map(x => x.id === item.id ? item : x) : [...s.triggers, item]
      return item
    })

    if (saved.status === 'Active' && !process.env.VERCEL) {
      try {
        const { ensureEmailSchedulerRunning, runEmailSchedulerTick } = await import('@/lib/email-triggers/scheduler-service')
        ensureEmailSchedulerRunning()
        setTimeout(() => { runEmailSchedulerTick().catch(() => {}) }, 500)
      } catch (err) {
        console.warn('[email-trigger-config] Post-save scheduler trigger skipped:', err)
      }
    }

    return NextResponse.json({ trigger: saved }, { headers })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Unable to save configuration' }, { status: 400, headers })
  }
}

export async function DELETE(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: 'Administrator access required' }, { status: 403, headers })
  if (req.headers.get('origin') !== req.nextUrl.origin) return NextResponse.json({ error: 'Invalid origin' }, { status: 403, headers })

  const id = req.nextUrl.searchParams.get('id') || ''
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return NextResponse.json({ error: 'Invalid trigger id' }, { status: 400, headers })
  const rev = req.nextUrl.searchParams.get('revision')
  const revision = rev !== null && /^\d+$/.test(rev) ? Number(rev) : undefined

  try {
    const removed = await transaction(s => removeTrigger(s, id, revision))
    return NextResponse.json({ deleted: removed.id, name: removed.name }, { headers })
  } catch (e) {
    const status = e instanceof TriggerDeleteError ? e.status : 400
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Unable to delete trigger' }, { status, headers })
  }
}

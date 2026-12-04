'use client'

import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Activity, AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Clock3, ExternalLink, HelpCircle, Mail, Plus, RefreshCw, Search, X } from 'lucide-react'
import { useAuth } from '@/hooks/use-auth'
import type { Dashboard } from '@/lib/trigger-monitor/model'
import type { FnRow } from '@/lib/trigger-monitor/fns'
import { groupBySheet } from '@/lib/trigger-monitor/dashboard-groups'
import { STATUSES, PRIORITIES, OPEN_STATUSES, type IssueStatus, type Priority } from '@/lib/trigger-monitor/issues'
import { CSV_TEMPLATE, type CsvRow } from '@/lib/trigger-monitor/csv-import'

type Data = Dashboard & { functions: FnRow[]; alertEmails: string[]; tokenDays: number; oauthReady: boolean; cronConfigured: boolean; googleSetup: { ready: boolean; missing: string[]; callbackUrl: string | null } }
const control = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 disabled:opacity-50'
const primary = 'rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50'
// Relative to when the server built the data, so it never reads "in the future" on a skewed browser clock.
const ago = (iso?: string | null, now?: string) => { if (!iso || !now) return '—'; const m = Math.max(0, Math.round((Date.parse(now) - Date.parse(iso)) / 60000)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago` }
const priorityStyle: Record<string, string> = { High: 'bg-red-600 text-white', Medium: 'bg-amber-100 text-amber-900', Low: 'bg-slate-100 text-slate-700' }
const issueStyle = (s: string) => (s === 'Resolved' ? 'bg-emerald-100 text-emerald-800' : s === 'Ignored' ? 'bg-slate-200 text-slate-600' : s === 'New' ? 'bg-red-100 text-red-800' : 'bg-indigo-100 text-indigo-800')
const isOpenIssue = (s?: string) => Boolean(s && (OPEN_STATUSES as readonly string[]).includes(s))
function RateBar({ ok, bad }: { ok: number; bad: number }) { const total = ok + bad; return total ? <div className="mt-1.5 flex h-1.5 w-full max-w-[9rem] overflow-hidden rounded-full bg-slate-200" role="img" aria-label={`${ok} passed, ${bad} failed`}><div className="bg-emerald-500" style={{ width: `${ok / total * 100}%` }} /><div className="bg-red-500" style={{ width: `${bad / total * 100}%` }} /></div> : null }
function Toggle({ open, onClick, label }: { open: boolean; onClick: () => void; label: string }) { return <button type="button" aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${label}`} onClick={onClick} className="mt-0.5 shrink-0 rounded-md border border-slate-300 bg-white p-1 text-slate-700 hover:bg-slate-100">{open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button> }
const stamp = (s?: string) => (s ? new Date(s).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—')
const secs = (ms?: number) => (ms === undefined ? '—' : `${(ms / 1000).toFixed(1)}s`)
const badge: Record<string, string> = { Failed: 'bg-red-100 text-red-800', Missed: 'bg-orange-100 text-orange-800', Healthy: 'bg-emerald-100 text-emerald-800', Idle: 'bg-slate-100 text-slate-700' }
const statusLabel = (s: string) => (s === 'Missed' ? 'Stopped running?' : s)
const every = (ms?: number | null) => (!ms ? '—' : ms < 3600000 ? `${Math.round(ms / 60000)} min` : `${(ms / 3600000).toFixed(1).replace(/\.0$/, '')} h`)
async function request(url: string, body?: unknown) {
  const res = await fetch(url, { cache: 'no-store', ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) })
  const data = await res.json(); if (!res.ok) throw Error(data.error || 'Request failed'); return data
}
/** A Script ID, or the ID inside any script editor / executions URL (…/projects/<id>/…). */
const scriptIdFrom = (input: string) => input.match(/\/projects\/([\w-]{10,200})/)?.[1] || input.trim()
/** Where the API says the Script ID was recorded in the shared tm_projects table. */
const projectsTableNote = (t?: { table: string; id?: number; error?: string }) =>
  t?.table === 'inserted' ? ` Added to tm_projects (#${t.id}).` : t?.table === 'exists' ? ` Already in tm_projects (#${t.id}).` : t?.table === 'error' ? ` Could not add to tm_projects: ${t.error}` : ''
function GoogleLink({ url, children }: { url?: string | null; children: React.ReactNode }) {
  return url
    ? <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-indigo-700 hover:underline">{children}<ExternalLink size={13} /></a>
    : <span className="text-sm text-slate-400">{children}: add Script ID below</span>
}

export default function TriggerManagement() {
  const params = useSearchParams()
  const { user, isLoading } = useAuth(), isAdmin = ['super_admin', 'super admin'].includes(String(user?.role || '').trim().toLowerCase())
  const [data, setData] = useState<Data | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(() => params.get('connection') === 'success' ? 'Google account connected. Its triggers are being loaded; this can take a minute.' : params.get('connection') === 'failed' ? 'Google connection failed. Sign in with the same account you added and allow all requested access.' : '')
  const [tab, setTab] = useState<'dashboard' | 'issues' | 'projects'>('dashboard'), [email, setEmail] = useState(''), [account, setAccount] = useState('all'), [query, setQuery] = useState(''), [status, setStatus] = useState('all')
  const [selected, setSelected] = useState<string | null>(params.get('trigger')), [assignee, setAssignee] = useState(''), [scriptInput, setScriptInput] = useState(''), [note, setNote] = useState(''), [snoozeHours, setSnoozeHours] = useState(4), [snoozeReason, setSnoozeReason] = useState(''), [alertList, setAlertList] = useState<string | null>(null)
  const [issueEdit, setIssueEdit] = useState<{ status?: IssueStatus; priority?: Priority; note: string }>({ note: '' }), [issueView, setIssueView] = useState<'open' | 'all' | 'closed'>('open')
  const [csvText, setCsvText] = useState(''), [csvRows, setCsvRows] = useState<CsvRow[] | null>(null)
  const [projectEmail, setProjectEmail] = useState(''), [scriptId, setScriptId] = useState(''), [projectName, setProjectName] = useState('')
  const refresh = useCallback(async () => { try { setData(await request('/api/trigger-monitor')); setError('') } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load dashboard') } }, [])
  useEffect(() => {
    if (!isAdmin) return
    let cancelled = false
    request('/api/trigger-monitor').then(value => { if (!cancelled) setData(value) }).catch(e => { if (!cancelled) setError(e.message) })
    const timer = setInterval(() => { if (!document.hidden) void refresh() }, 30000)
    return () => { cancelled = true; clearInterval(timer) }
  }, [isAdmin, refresh])
  async function perform(fn: () => Promise<void>) { setBusy(true); setError(''); setNotice(''); try { await fn(); await refresh() } catch (e) { setError(e instanceof Error ? e.message : 'Operation failed') } finally { setBusy(false) } }
  async function connect(address: string) { await perform(async () => { const result = await request('/api/trigger-monitor/connect', { email: address }); window.location.assign(result.url) }) }

  const all = data?.functions || [], active = all.filter(t => t.status !== 'Idle')
  const ok = all.reduce((n, t) => n + t.ok24, 0), failed = all.reduce((n, t) => n + t.fail24, 0)
  const filtered = all.filter(t => (account === 'all' || t.email === account) && (status === 'all' || t.status === status) && [t.email, t.projectName, t.functionName, t.sheetName].join(' ').toLowerCase().includes(query.toLowerCase()))
  const detail = all.find(t => t.key === selected)
  const groups = groupBySheet(filtered)
  // Sheet and project blocks start closed and open only when the person clicks (or uses Open all).
  const [openOverride, setOpenOverride] = useState<Record<string, boolean>>({})
  const isOpen = (k: string) => openOverride[k] ?? false
  const flip = (k: string) => setOpenOverride(o => ({ ...o, [k]: !o[k] }))
  const setAll = (open: boolean) => setOpenOverride(Object.fromEntries(groups.flatMap(g => [g.key, ...g.projects.map(p => g.key + '>' + p.key)]).map(k => [k, open])))
  const accountEmail = projectEmail || data?.accounts[0]?.email || ''
  const detailRef = useRef<HTMLElement>(null), guideRef = useRef<HTMLDialogElement>(null)
  // Bring the details panel into view when a trigger is opened (Details click or ?trigger= link from the email).
  useEffect(() => { if (detail) detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, [selected, Boolean(detail)]) // eslint-disable-line react-hooks/exhaustive-deps
  function openGuide(section?: string) {
    guideRef.current?.showModal()
    if (section) requestAnimationFrame(() => document.getElementById(section)?.scrollIntoView({ block: 'start' }))
  }
  if (isLoading) return <div className="p-8">Loading account…</div>
  if (!isAdmin) return <div className="p-8">Super administrator access required.</div>

  return <div className="space-y-6">
    <section className="rounded-xl bg-gradient-to-r from-blue-600 via-blue-700 to-indigo-700 p-6 text-white shadow-lg sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4"><div className="rounded-xl border border-white/30 bg-white/20 p-3"><Activity size={30} /></div>
          <div><h1 className="text-2xl font-bold sm:text-3xl">Trigger Management</h1><p className="mt-1 text-sm text-blue-100">Every Google Apps Script trigger across company accounts — failing ones first</p></div></div>
        <div className="flex gap-2">
          <button onClick={() => openGuide()} className="flex items-center gap-2 rounded-lg border border-white/30 bg-white/10 px-4 py-2 text-sm"><HelpCircle size={16} /> How to use</button>
          <button disabled={busy} onClick={() => perform(refresh)} className="flex items-center gap-2 rounded-lg border border-white/30 bg-white/10 px-4 py-2 text-sm"><RefreshCw size={16} /> Refresh</button>
        </div>
      </div>
      <p className="mt-5 text-xs text-blue-100">Settings / Automation / Trigger Management · Times in IST · Updates every 15 minutes</p>
    </section>
    {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>}
    {notice && <div role="status" className="rounded-lg border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-900">{notice}</div>}

    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <h2 className="flex items-center gap-2 border-b bg-gradient-to-r from-indigo-50 to-white px-5 py-3 font-semibold"><Mail size={18} />Add the Google account that owns triggers</h2>
      <form className="flex flex-wrap gap-3 p-5" onSubmit={e => { e.preventDefault(); void perform(async () => { await request('/api/trigger-monitor', { action: 'account', email }); setEmail(''); setNotice('Account added. Click Connect Google next to it and allow access.'); setTab('projects') }) }}>
        <input aria-label="New Google account email" type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="Google email ID" className={`${control} min-w-0 flex-1`} />
        <button disabled={busy} className={primary}><Plus className="mr-1 inline" size={16} />Add account</button>
      </form>
    </section>

    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">{([
      ['Active triggers', data ? active.length : '—', `${all.length} seen in 30 days · ${data?.accounts.length || 0} accounts`, Activity],
      ['Needs attention', data ? all.filter(t => (t.status === 'Failed' || t.status === 'Missed') && !t.snoozed).length : '—', `${all.filter(t => t.status === 'Failed' && !t.snoozed).length} failing · ${all.filter(t => t.status === 'Missed' && !t.snoozed).length} stopped · ${all.filter(t => t.snoozed).length} snoozed`, AlertTriangle],
      ['Success (24h)', ok + failed ? `${(ok / (ok + failed) * 100).toFixed(1)}%` : '—', `${ok} successful runs`, CheckCircle2],
      ['Failures (24h)', ok + failed ? `${(failed / (ok + failed) * 100).toFixed(1)}%` : '—', `${failed} failed / timed-out runs`, Clock3],
    ] as const).map(([label, value, sub, Icon], i) => <div key={label} className={`rounded-xl border border-slate-200 border-t-4 bg-white p-4 shadow-sm ${i === 1 || i === 3 ? 'border-t-red-500' : 'border-t-indigo-500'}`}>
      <div className="flex items-center justify-between text-xs text-slate-500"><span>{label}</span><Icon size={17} /></div>
      <p className="my-2 text-3xl font-bold text-slate-900">{String(value)}</p><p className="text-xs text-slate-500">{sub}</p></div>)}</div>

    <div className="grid gap-3 lg:grid-cols-3">{data?.accounts.map(a => <button key={a.email} aria-pressed={account === a.email} onClick={() => { setAccount(account === a.email ? 'all' : a.email); setTab('dashboard') }} className={`break-all rounded-xl border bg-white p-4 text-left shadow-sm ${account === a.email ? 'border-indigo-500 ring-1 ring-indigo-500' : 'border-slate-200'}`}>
      <span className="text-sm font-semibold">{a.email}</span>
      <p className="mt-2 text-sm">{all.filter(t => t.email === a.email && t.status !== 'Idle').length} triggers · <span className="text-red-700">{all.filter(t => t.email === a.email && t.status === 'Failed').length} failing</span></p>
      <p className="mt-1 text-xs text-slate-500">{a.connected ? `Last sync ${stamp(a.processSyncedAt)}` : 'Google not connected'}</p>
      {a.syncError && <p className="mt-1 text-xs text-red-700">{a.syncError}</p>}
    </button>)}</div>

    <nav className="flex flex-wrap gap-2 border-b pb-3" aria-label="Trigger management sections">{([['dashboard', 'Trigger Dashboard'], ['issues', `Issues${data ? ` (${all.filter(t => isOpenIssue(t.issue?.status)).length} open)` : ''}`], ['projects', 'Accounts & Projects']] as const).map(([id, label]) => <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)} className={tab === id ? primary : control}>{label}</button>)}</nav>

    {tab === 'dashboard' && <>
      <section className="rounded-xl border bg-white p-4"><div className="mb-3 flex items-center gap-2 font-semibold"><Search size={17} />Filters & Search</div>
        <div className="flex flex-wrap gap-3">
          <input className={`${control} min-w-0 flex-1`} aria-label="Search triggers" placeholder="Project, function, sheet or email…" value={query} onChange={e => setQuery(e.target.value)} />
          <select aria-label="Account filter" className={control} value={account} onChange={e => setAccount(e.target.value)}><option value="all">All accounts</option>{data?.accounts.map(a => <option key={a.email}>{a.email}</option>)}</select>
          <select aria-label="Status filter" className={control} value={status} onChange={e => setStatus(e.target.value)}>{['all', 'Failed', 'Missed', 'Healthy', 'Idle'].map(s => <option key={s} value={s}>{s === 'all' ? 'All statuses' : statusLabel(s)}</option>)}</select>
        </div></section>
      {groups.length > 0 && <div className="flex flex-wrap items-center gap-2"><button className={control} onClick={() => setAll(true)}>Open all</button><button className={control} onClick={() => setAll(false)}>Close all</button></div>}
      <div className="max-h-[75vh] overflow-auto rounded-xl border border-slate-200 bg-white shadow-sm"><table className="w-full min-w-[900px] table-fixed text-left text-sm">
        <colgroup><col /><col className="w-40" /><col className="w-48" /><col className="w-44" /><col className="w-28" /></colgroup>
        <thead className="sticky top-0 z-10 bg-indigo-50 text-xs uppercase text-slate-600 shadow-sm"><tr>{['Sheet › Project › Function', 'Status', 'Passed / Failed (24h)', 'Last run', 'Actions'].map(h => <th key={h} className="p-4">{h}</th>)}</tr></thead>
        {groups.map(g => <tbody key={g.key} className="border-t-4 border-slate-200">
          <tr className="border-l-4 border-l-indigo-600 bg-slate-100"><td colSpan={5} className="p-4"><div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-start gap-2"><Toggle open={isOpen(g.key)} onClick={() => flip(g.key)} label={g.name} />
              <div className="min-w-0"><p className="text-xs font-semibold uppercase text-slate-500">{g.isSheet ? 'Sheet' : 'Project · sheet not linked'}</p><p className="break-words text-base font-semibold">{g.name}</p>
                <p className="break-all text-xs text-slate-500">{g.ownerLabel} · {g.projects.length} project{g.projects.length === 1 ? '' : 's'} · {g.functions.length} trigger{g.functions.length === 1 ? '' : 's'}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs">{(['Failed', 'Missed', 'Healthy', 'Idle'] as const).map(st => { const c = g.functions.filter(f => f.status === st).length; return c ? <span key={st} className={`rounded px-1.5 py-0.5 font-medium ${badge[st]}`}>{c} {statusLabel(st).toLowerCase()}</span> : null })}</div></div></div>
            <div className="flex flex-wrap items-center gap-4"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${badge[g.status] || 'bg-slate-200 text-slate-700'}`}>{statusLabel(g.status)}</span>{g.isSheet && <GoogleLink url={g.sheetUrl}>Open sheet</GoogleLink>}</div>
          </div></td></tr>
          {isOpen(g.key) && g.projects.map(pr => { const pk = g.key + '>' + pr.key; return <Fragment key={pk}>
            <tr className="border-l-4 border-l-indigo-300 border-t bg-slate-50"><td colSpan={5} className="py-3 pl-8 pr-4"><div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-start gap-2"><Toggle open={isOpen(pk)} onClick={() => flip(pk)} label={pr.name} />
                <div className="min-w-0"><p className="text-xs font-semibold uppercase text-indigo-700">Project</p><p className="break-words font-semibold">{pr.name}</p><p className="break-all text-xs text-slate-500">{pr.email} · {pr.functions.length} trigger{pr.functions.length === 1 ? '' : 's'}{pr.ok24 + pr.fail24 ? ` · ${pr.ok24} passed / ${pr.fail24} failed (24h)` : ''}</p></div></div>
              <div className="flex flex-wrap items-center gap-4"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${badge[pr.status] || 'bg-slate-200 text-slate-700'}`}>{statusLabel(pr.status)}</span>{pr.linked ? <GoogleLink url={pr.scriptUrl}>Open script</GoogleLink> : <span className="text-xs text-slate-500">Script not linked — open Details to link</span>}</div>
            </div></td></tr>
            {isOpen(pk) && pr.functions.map(t => <tr key={t.key} className={`border-l-4 border-t hover:bg-indigo-50/40 ${t.key === selected ? 'bg-indigo-50 border-l-indigo-500' : t.status === 'Failed' ? 'border-l-red-500' : t.status === 'Missed' ? 'border-l-orange-400' : 'border-l-emerald-400'}`}>
              <td className="p-4 pl-16"><div className="break-all font-mono text-sm font-medium">{t.functionName}</div>{t.status === 'Failed' && <div className="mt-1 text-xs text-red-700">{t.consecutiveFailures} failed in a row</div>}</td>
              <td className="p-4"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${badge[t.status]}`}>{statusLabel(t.status)}</span><div className="mt-1 flex flex-wrap gap-1">{t.slow && <span className="rounded bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-800">Slow</span>}{t.snoozed && <span className="rounded bg-slate-200 px-1.5 text-[11px] font-semibold text-slate-700">Snoozed</span>}{t.acknowledgedAt && <span className="text-xs text-slate-500">Acknowledged</span>}{isOpenIssue(t.issue?.status) && <span className={`rounded px-1.5 text-[11px] font-semibold ${issueStyle(t.issue!.status)}`}>Issue: {t.issue!.status}</span>}</div></td>
              <td className="p-4">{t.successRate === null ? '—' : `${t.successRate.toFixed(1)}% passed`}<div className="text-xs text-slate-500">{t.ok24} passed · {t.fail24} failed</div><RateBar ok={t.ok24} bad={t.fail24} /></td>
              <td className="p-4 text-xs"><div className="text-sm font-medium text-slate-800">{ago(t.lastRunAt, data?.generatedAt)}</div><div className="text-slate-500">{stamp(t.lastRunAt)}</div>{t.running && <div className="mt-1 text-indigo-700">Running now</div>}</td>
              <td className="p-4"><button className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100" onClick={() => { setSelected(t.key); setAssignee(t.assignee || ''); setIssueEdit({ note: '' }) }}>Details</button></td>
            </tr>)}
          </Fragment> })}
        </tbody>)}
        {!groups.length && <tbody><tr><td colSpan={5} className="p-12 text-center text-slate-500">{!data ? 'Loading…' : all.length ? 'No triggers match these filters.' : <>No triggers yet. <button className="font-semibold text-indigo-700 underline" onClick={() => openGuide('guide-connect')}>See how to connect an account</button></>}</td></tr></tbody>}
      </table></div>
      <p className="text-xs text-slate-500">{groups.length} sheet/project block{groups.length === 1 ? '' : 's'} · {filtered.length} of {all.length} triggers</p>

      {detail && <section ref={detailRef} className="scroll-mt-24 rounded-xl border border-indigo-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">{detail.projectName} → <span className="font-mono">{detail.functionName}</span></h2><button className={control} onClick={() => setSelected(null)}>Close</button></div>
        {detail.lastError && <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4">
          <p className="text-sm font-semibold text-red-900">❌ Error from Google <span className="font-normal text-red-700">· {stamp(detail.lastError.at)}{detail.lastError.trigger ? ` · ${detail.lastError.trigger} trigger` : ''}</span></p>
          <pre className="mt-2 whitespace-pre-wrap break-words font-mono text-xs text-red-900">{detail.lastError.message}</pre>
          <p className="mt-2 text-xs text-slate-500">From Google&apos;s failure email in {detail.email}.</p>
        </div>}
        {detail.diagnosis && <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4">
          <p className="text-sm font-semibold text-indigo-900">💡 Likely cause &amp; quick fix</p>
          <p className="mt-1 text-sm text-slate-800">{detail.diagnosis.cause}</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-700">{detail.diagnosis.steps.map(step => <li key={step}>{step}</li>)}</ol>
          <p className="mt-2 text-xs text-slate-500">{detail.diagnosisFromError ? 'Based on the error message above.' : 'Based on the run pattern (no error email received yet).'} <a href={detail.logsUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-indigo-700 underline">Confirm in Execution logs</a></p>
        </div>}
        {detail.issue && (() => { const i = detail.issue; const okSince = detail.recent.filter(r => r.ok && r.at > i.statusAt).length; return <div className="mt-4 rounded-xl border border-slate-200 p-4">
          <div className="flex flex-wrap items-center gap-2"><p className="text-sm font-semibold">Issue</p><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${issueStyle(i.status)}`}>{i.status}</span><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${priorityStyle[i.priority]}`}>{i.priority} priority</span><span className="text-xs text-slate-500">{i.kind} · opened {ago(i.openedAt, data?.generatedAt)} · updated {ago(i.updatedAt, data?.generatedAt)}</span></div>
          {i.status === 'Fix Applied / Monitoring' && <p className="mt-2 text-sm text-slate-700">{okSince ? `✅ ${okSince} successful run${okSince === 1 ? '' : 's'} since the fix. Resolve the issue when you are confident.` : 'Waiting for the next successful run to confirm the fix.'}</p>}
          <form className="mt-3 flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); void perform(async () => { await request('/api/trigger-monitor', { action: 'issue', key: detail.key, status: issueEdit.status, priority: issueEdit.priority, note: issueEdit.note || undefined }); setIssueEdit({ note: '' }); setNotice('Issue updated.') }) }}>
            <select aria-label="Issue status" className={control} value={issueEdit.status ?? i.status} onChange={e => setIssueEdit(v => ({ ...v, status: e.target.value as IssueStatus }))}>{STATUSES.map(x => <option key={x}>{x}</option>)}</select>
            <select aria-label="Issue priority" className={control} value={issueEdit.priority ?? i.priority} onChange={e => setIssueEdit(v => ({ ...v, priority: e.target.value as Priority }))}>{PRIORITIES.map(x => <option key={x}>{x}</option>)}</select>
            <input aria-label="Issue comment" maxLength={1000} placeholder="Comment (optional)" value={issueEdit.note} onChange={e => setIssueEdit(v => ({ ...v, note: e.target.value }))} className={`${control} min-w-0 flex-1`} />
            <button disabled={busy || (!issueEdit.note.trim() && (issueEdit.status ?? i.status) === i.status && (issueEdit.priority ?? i.priority) === i.priority)} className={primary}>Update issue</button>
          </form>
          <details className="mt-3"><summary className="cursor-pointer text-xs font-medium text-indigo-700">History ({i.history.length})</summary>
            <ul className="mt-2 space-y-1.5">{i.history.map(h => <li key={h.at + h.action} className="text-xs text-slate-600"><span className="font-medium text-slate-800">{h.action}</span>{h.note ? ` — ${h.note}` : ''}<span className="text-slate-400"> · {h.by} · {stamp(h.at)}</span></li>)}</ul>
          </details>
        </div> })()}
        <div className="mt-4 grid gap-4 md:grid-cols-3">{([
          ['Account (trigger runs as)', detail.email], ['Sheet', detail.sheetName || (detail.scriptId ? 'No sheet (standalone script) or not visible to this account' : 'Unknown — add the Script ID below')], ['Sheet owner', detail.sheetOwner || '—'],
          ['Trigger type', detail.processType === 'TIME_DRIVEN' ? 'Time-driven' : detail.processType === 'TRIGGER' ? 'Event (edit / form submit / etc.)' : detail.processType], ['Usually runs every', every(detail.intervalMs)], ['Consecutive failures', String(detail.consecutiveFailures)],
          ['Last success', stamp(detail.lastSuccessAt)], ['Last failure', stamp(detail.lastFailureAt)], ['Last run', stamp(detail.lastRunAt)],
        ] as const).map(([k, v]) => <div key={k}><p className="text-xs text-slate-500">{k}</p><p className="mt-1 break-words text-sm">{v}</p></div>)}</div>
        <div className="my-5 flex flex-wrap gap-5"><GoogleLink url={detail.sheetUrl}>Open sheet</GoogleLink><GoogleLink url={detail.scriptUrl}>Open script</GoogleLink><GoogleLink url={detail.logsUrl}>Execution logs (exact error)</GoogleLink></div>
        {!detail.scriptId && <form className="mb-5 rounded-lg border border-amber-200 bg-amber-50 p-4" onSubmit={e => {
          e.preventDefault()
          // Accept a Script ID or any script editor / executions URL (…/projects/<id>/…).
          const id = scriptIdFrom(scriptInput)
          void perform(async () => {
            const r = await request('/api/trigger-monitor', { action: 'project', email: detail.email, scriptId: id, name: detail.projectName, functionName: detail.functionName, key: detail.key })
            setScriptInput('')
            setNotice((r.linked
              ?`Script linked${r.sheetName ? ` · Sheet: ${r.sheetName}` : ''}. Open script / sheet links now work for every trigger of "${detail.projectName}".${r.mapError ? ` Google could not verify it yet: ${r.mapError}` : ''}`
              : `Saved, but Google reports this script as "${r.title}", not "${detail.projectName}". Check the Script ID and try again.`) + projectsTableNote(r.projectsTable))
          })
        }}>
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-amber-900">Link this project&apos;s script (one time)<button type="button" className="text-xs font-medium text-indigo-700 underline" onClick={() => openGuide('guide-link')}>How to find it?</button></p>
          <div className="mt-3 flex flex-wrap gap-2">
            <input required aria-label="Script ID or script URL" placeholder="Script ID or script editor URL" value={scriptInput} onChange={e => setScriptInput(e.target.value)} className={`${control} min-w-0 flex-1 font-mono`} />
            <button disabled={busy || !scriptInput.trim()} className={primary}>Save Script ID</button>
          </div>
        </form>}
        <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); void perform(async () => { await request('/api/trigger-monitor', { action: 'assign', key: detail.key, assignee }); setNotice('Developer assignment saved.') }) }}>
          <input aria-label="Assigned developer email" type="email" placeholder="Developer email" value={assignee} onChange={e => setAssignee(e.target.value)} className={control} />
          <button disabled={busy} className={primary}>Assign developer</button>
          <button disabled={busy || detail.status !== 'Failed'} type="button" className={control} onClick={() => perform(async () => { await request('/api/trigger-monitor', { action: 'acknowledge', key: detail.key }); setNotice('Acknowledged. It stays Failed until the next successful run.') })}>Acknowledge failure</button>
        </form>
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border p-3">
          <span className="text-sm font-semibold">{detail.snoozed ? `Snoozed until ${stamp(detail.snoozedUntil)}${detail.snoozeReason ? ` — ${detail.snoozeReason}` : ''}` : 'Snooze alerts'}</span>
          {detail.snoozed
            ? <button disabled={busy} className={control} onClick={() => perform(async () => { await request('/api/trigger-monitor', { action: 'snooze', key: detail.key, hours: 0 }); setNotice('Snooze removed.') })}>Unsnooze</button>
            : <>
              <select aria-label="Snooze duration" className={control} value={snoozeHours} onChange={e => setSnoozeHours(Number(e.target.value))}>{[[1, '1 hour'], [4, '4 hours'], [24, '1 day'], [72, '3 days'], [168, '7 days']].map(([h, l]) => <option key={h} value={h}>{l}</option>)}</select>
              <input aria-label="Snooze reason" placeholder="Reason (optional)" value={snoozeReason} onChange={e => setSnoozeReason(e.target.value)} className={`${control} min-w-0 flex-1`} />
              <button disabled={busy} className={control} onClick={() => perform(async () => { await request('/api/trigger-monitor', { action: 'snooze', key: detail.key, hours: snoozeHours, reason: snoozeReason }); setSnoozeReason(''); setNotice('Snoozed. No alerts for this trigger until the snooze ends.') })}>Snooze</button>
            </>}
        </div>
        <h3 className="mb-2 mt-6 font-semibold">Fix notes</h3>
        <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); void perform(async () => { await request('/api/trigger-monitor', { action: 'note', key: detail.key, text: note }); setNote(''); setNotice('Note saved.') }) }}>
          <input aria-label="Fix note" maxLength={1000} placeholder="What was wrong and how it was fixed…" value={note} onChange={e => setNote(e.target.value)} className={`${control} min-w-0 flex-1`} />
          <button disabled={busy || !note.trim()} className={primary}>Add note</button>
        </form>
        {!!detail.notes?.length && <ul className="mt-3 space-y-2">{detail.notes.map(n => <li key={n.at} className="rounded-lg bg-slate-50 p-3 text-sm"><p className="whitespace-pre-wrap">{n.text}</p><p className="mt-1 text-xs text-slate-500">{n.by} · {stamp(n.at)}</p></li>)}</ul>}
        <h3 className="mb-2 mt-6 font-semibold">Latest runs</h3>
        <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr><th className="p-2">Started (IST)</th><th className="p-2">Result</th><th className="p-2">Duration</th></tr></thead>
          <tbody>{detail.recent.map(r => <tr key={r.at} className="border-t"><td className="p-2">{stamp(r.at)}</td><td className={`p-2 font-semibold ${r.ok ? 'text-emerald-700' : 'text-red-700'}`}>{r.status === 'COMPLETED' ? 'Completed' : r.status === 'TIMED_OUT' ? 'Timed out' : 'Failed'}</td><td className="p-2">{secs(r.durationMs)}</td></tr>)}</tbody></table></div>
      </section>}
    </>}

    {tab === 'issues' && (() => {
      const rank = (st: string) => (isOpenIssue(st) ? 0 : 1), prio: Record<string, number> = { High: 0, Medium: 1, Low: 2 }
      const list = all.filter(t => t.issue && (issueView === 'all' || (issueView === 'open') === isOpenIssue(t.issue.status)))
        .sort((a, b) => rank(a.issue!.status) - rank(b.issue!.status) || prio[a.issue!.priority] - prio[b.issue!.priority] || a.issue!.openedAt.localeCompare(b.issue!.openedAt))
      return <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-2"><select aria-label="Issue view" className={control} value={issueView} onChange={e => setIssueView(e.target.value as typeof issueView)}><option value="open">Open issues</option><option value="closed">Resolved &amp; ignored</option><option value="all">All issues</option></select><button type="button" className="text-xs font-medium text-indigo-700 underline" onClick={() => openGuide('guide-issues')}>How issues work</button></div>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm"><table className="w-full min-w-[900px] text-left text-sm">
          <thead className="bg-indigo-50 text-xs uppercase text-slate-600"><tr>{['Trigger', 'Issue', 'Priority', 'Developer', 'Opened', 'Last update', ''].map(h => <th key={h} className="p-3">{h}</th>)}</tr></thead>
          <tbody>{list.map(t => <tr key={t.key} className="border-t hover:bg-slate-50">
            <td className="p-3"><div className="font-semibold">{t.projectName} → <span className="font-mono">{t.functionName}</span></div><div className="text-xs text-slate-500">{t.email}{t.sheetName ? ` · ${t.sheetName}` : ''}</div></td>
            <td className="p-3"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${issueStyle(t.issue!.status)}`}>{t.issue!.status}</span><div className="mt-1 text-xs text-slate-500">{t.issue!.kind} · now {statusLabel(t.status)}</div></td>
            <td className="p-3"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${priorityStyle[t.issue!.priority]}`}>{t.issue!.priority}</span></td>
            <td className="p-3 text-xs">{t.assignee || <span className="text-slate-400">Unassigned</span>}</td>
            <td className="p-3 text-xs">{ago(t.issue!.openedAt, data?.generatedAt)}</td>
            <td className="p-3 text-xs">{ago(t.issue!.updatedAt, data?.generatedAt)}<div className="text-slate-500">{t.issue!.history[0]?.action}</div></td>
            <td className="p-3"><button className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100" onClick={() => { setTab('dashboard'); setSelected(t.key); setAssignee(t.assignee || ''); setIssueEdit({ note: '' }) }}>Open</button></td>
          </tr>)}
            {!list.length && <tr><td colSpan={7} className="p-10 text-center text-slate-500">{issueView === 'open' ? '✅ No open issues.' : 'No issues in this view.'}</td></tr>}
          </tbody></table></div>
      </section>
    })()}

    {tab === 'projects' && data && !data.oauthReady && <section className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-5">
      <h2 className="font-semibold">Complete Google connection setup</h2>
      <p className="text-sm">Missing server configuration: {data.googleSetup.missing.join(', ')}. Add these in the Vercel project environment variables, then redeploy.</p>
      <button className="text-sm font-semibold text-indigo-700 underline" onClick={() => openGuide('guide-admin')}>Step-by-step setup guide</button>
      <label className="block text-sm">Authorized redirect URI<input readOnly aria-label="Google OAuth redirect URI" value={data.googleSetup.callbackUrl || 'Configure application URL first'} className={`${control} mt-1 w-full font-mono`} /></label>
      <a className="inline-block text-sm font-semibold text-indigo-700 underline" href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noopener noreferrer">Open Google Cloud OAuth clients</a>
    </section>}

    {tab === 'projects' && <div className="space-y-5">
      <section className="rounded-xl border bg-white p-5"><h2 className="mb-1 font-semibold">Google accounts</h2>
        {data?.accounts.map(a => <div key={a.email} className="flex flex-wrap items-center justify-between gap-3 border-t py-4">
          <div><p className="break-all text-sm font-semibold">{a.email}</p><p className="text-xs text-slate-500">Last trigger sync: {stamp(a.processSyncedAt)}</p>{a.connected && a.connectedAt && data.tokenDays > 0 && Date.parse(data.generatedAt) > Date.parse(a.connectedAt) + (data.tokenDays - 1) * 86400000 && <p className="text-xs font-semibold text-orange-700">🔑 Connection expires around {stamp(new Date(Date.parse(a.connectedAt) + data.tokenDays * 86400000).toISOString())} — click Reconnect</p>}{a.syncError && <p className="text-xs text-red-700">{a.syncError}</p>}{a.connected && (a.mailError ? <p className="text-xs text-amber-700">{a.mailError}</p> : a.mailSyncedAt && <p className="text-xs text-slate-500">Failure emails read: {stamp(a.mailSyncedAt)}</p>)}{a.scanError && <p className="text-xs text-red-700">{a.scanError}</p>}</div>
          <div className="flex flex-wrap gap-2">
            <button disabled={busy || !data.oauthReady} className={primary} onClick={() => connect(a.email)}>{a.connected ? 'Reconnect' : 'Connect Google'}</button>
            <button disabled={busy || !a.connected} className={control} onClick={() => perform(async () => { const r = await request('/api/trigger-monitor', { action: 'sync', email: a.email }); setNotice(`${r.runs} runs read.${r.partial ? ' Older runs were skipped.' : ''}`); setTab('dashboard') })}>Sync now</button>
            {a.connected && <button disabled={busy} className={control} onClick={() => { if (window.confirm('Disconnect this account? Its triggers stop updating.')) void perform(async () => { await request('/api/trigger-monitor', { action: 'disconnect', email: a.email }); setNotice('Disconnected. Google access can also be removed at myaccount.google.com/permissions.') }) }}>Disconnect</button>}
          </div></div>)}
        <form className="mt-4 flex flex-wrap items-center gap-2 border-t pt-4" onSubmit={e => { e.preventDefault(); const emails = (alertList ?? data?.alertEmails.join(', ') ?? '').split(/[,;\s]+/).map(x => x.trim()).filter(Boolean); void perform(async () => { await request('/api/trigger-monitor', { action: 'alerts', emails }); setAlertList(null); setNotice('Alert emails saved.') }) }}>
          <label htmlFor="alert-emails" className="text-sm font-semibold">Alert emails</label>
          <input id="alert-emails" placeholder="dev1@kairali.com, dev2@kairali.com" value={alertList ?? data?.alertEmails.join(', ') ?? ''} onChange={e => setAlertList(e.target.value)} className={`${control} min-w-0 flex-1`} />
          <button disabled={busy} className={primary}>Save</button>
          <button type="button" className="text-xs font-medium text-indigo-700 underline" onClick={() => openGuide('guide-alerts')}>Who gets alerts?</button>
        </form>
        <p className="mt-3 text-xs text-slate-500">Last background sync: {stamp(data?.heartbeat)}{data && !data.cronConfigured && <span className="text-red-700"> · CRON_SECRET missing — background sync will not run</span>}</p>
      </section>

      <section className="rounded-xl border bg-white p-5"><h2 className="font-semibold">Bulk link scripts (CSV)</h2>
        <p className="mt-1 flex flex-wrap gap-3 text-xs"><a className="font-medium text-indigo-700 underline" href={`data:text/csv;charset=utf-8,${encodeURIComponent(CSV_TEMPLATE)}`} download="trigger-scripts-template.csv">Download template</a><button type="button" className="font-medium text-indigo-700 underline" onClick={() => openGuide('guide-csv')}>How to fill it</button></p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input aria-label="CSV file" type="file" accept=".csv,text/csv" className="text-sm" onChange={e => { const file = e.target.files?.[0]; if (file) void file.text().then(t => { setCsvText(t); setCsvRows(null) }) }} />
        </div>
        <textarea aria-label="CSV text" rows={4} placeholder={'account,script,project_name\nowner@kairali.com,<Script ID or URL>,Leads automation'} value={csvText} onChange={e => { setCsvText(e.target.value); setCsvRows(null) }} className={`${control} mt-2 w-full font-mono text-xs`} />
        <div className="mt-2 flex flex-wrap gap-2">
          <button disabled={busy || !csvText.trim()} className={control} onClick={() => perform(async () => { const r = await request('/api/trigger-monitor', { action: 'csvPreview', csv: csvText }); setCsvRows(r.rows) })}>Preview</button>
          <button disabled={busy || !csvRows?.some(r => r.status === 'new')} className={primary} onClick={() => perform(async () => { const r = await request('/api/trigger-monitor', { action: 'csvImport', csv: csvText }); setCsvRows(null); setCsvText(''); setNotice(`${r.added} script${r.added === 1 ? '' : 's'} linked; ${r.mapped} checked with Google now${r.remaining ? `, ${r.remaining} more within the next background syncs` : ''}. ${r.skipped} row${r.skipped === 1 ? '' : 's'} skipped (already linked or invalid).`) })}>Import {csvRows ? csvRows.filter(r => r.status === 'new').length : ''} new</button>
        </div>
        {csvRows && <div className="mt-3 max-h-72 overflow-auto rounded-lg border"><table className="w-full text-left text-xs"><thead className="sticky top-0 bg-slate-50"><tr><th className="p-2">Row</th><th className="p-2">Account</th><th className="p-2">Script ID</th><th className="p-2">Name</th><th className="p-2">Result</th></tr></thead>
          <tbody>{csvRows.map(r => <tr key={r.line} className="border-t"><td className="p-2">{r.line}</td><td className="p-2">{r.account}</td><td className="break-all p-2 font-mono">{r.scriptId || '—'}</td><td className="p-2">{r.name || '—'}</td><td className={`p-2 font-medium ${r.status === 'error' ? 'text-red-700' : r.status === 'new' ? 'text-emerald-700' : 'text-slate-500'}`}>{r.status === 'error' ? r.errors.join('; ') : r.status === 'new' ? 'Will be linked' : 'Already linked'}</td></tr>)}</tbody></table></div>}
      </section>

      <section className="rounded-xl border bg-white p-5"><h2 className="font-semibold">Link a sheet&apos;s script (shows the sheet name on its triggers)</h2>
        <button className="mt-1 text-xs font-medium text-indigo-700 underline" onClick={() => openGuide('guide-link')}>How to find a Script ID?</button>
        <form onSubmit={e => { e.preventDefault(); void perform(async () => { const r = await request('/api/trigger-monitor', { action: 'project', email: accountEmail, scriptId: scriptIdFrom(scriptId), name: projectName || 'Apps Script project' }); setScriptId(''); setProjectName(''); setNotice('Script linked. Its project and sheet now show on matching triggers.' + projectsTableNote(r.projectsTable)) }) }} className="mt-4 grid gap-3 md:grid-cols-4">
          <select aria-label="Project account" className={control} value={accountEmail} onChange={e => setProjectEmail(e.target.value)}>{data?.accounts.map(a => <option key={a.email}>{a.email}</option>)}</select>
          <input required className={control} aria-label="Script ID" placeholder="Script ID or script URL" value={scriptId} onChange={e => setScriptId(e.target.value)} />
          <input className={control} aria-label="Project name" placeholder="Name (optional)" value={projectName} onChange={e => setProjectName(e.target.value)} />
          <button disabled={busy || !accountEmail} className={primary}>Link script</button>
        </form>
        {!!data?.projects.length && <div className="mt-5 overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr className="text-slate-500"><th className="p-2">Project</th><th className="p-2">Sheet</th><th className="p-2">Account</th><th className="p-2">Functions seen (7 days)</th><th className="p-2">Checked</th></tr></thead>
          <tbody>{data.projects.map(p => <tr key={p.key} className="border-t"><td className="p-2 font-semibold">{p.name}</td><td className="p-2">{p.sheetName || '—'}</td><td className="p-2">{p.email}</td><td className="p-2">{p.functions?.length ? p.functions.join(', ') : '—'}</td><td className="p-2">{p.mapError ? <span className="text-red-700">{p.mapError}</span> : stamp(p.mappedAt)}</td></tr>)}</tbody></table></div>}
      </section>
    </div>}

    <dialog ref={guideRef} aria-labelledby="guide-title" onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close() }} className="m-auto w-[min(760px,94vw)] max-h-[85vh] rounded-2xl p-0 shadow-2xl backdrop:bg-slate-900/50">
      <div className="sticky top-0 flex items-center justify-between border-b bg-white px-6 py-4">
        <h2 id="guide-title" className="flex items-center gap-2 text-lg font-bold text-slate-900"><HelpCircle size={20} className="text-indigo-600" />How to use Trigger Management</h2>
        <button aria-label="Close guide" className="rounded-lg p-1 text-slate-500 hover:bg-slate-100" onClick={() => guideRef.current?.close()}><X size={20} /></button>
      </div>
      <div className="space-y-6 px-6 py-5 text-sm leading-relaxed text-slate-700 [&_h3]:mb-2 [&_h3]:font-semibold [&_h3]:text-slate-900 [&_li]:ml-5 [&_ol]:list-decimal [&_ol]:space-y-1 [&_ul]:list-disc [&_ul]:space-y-1">
        <p>This page shows every Google Apps Script trigger that runs under your company Google accounts. Failing triggers are shown first so a developer can open the script and fix it. Nothing needs to be added inside the scripts.</p>
        <section id="guide-connect" className="scroll-mt-20"><h3>1. Connect a Google account</h3><ol>
          <li>Type the Google email that owns the triggers and click <b>Add account</b>.</li>
          <li>Open <b>Accounts &amp; Projects</b> → click <b>Connect Google</b> next to that email.</li>
          <li>Sign in with <b>that same account</b> and click <b>Allow</b>. If Google says &quot;app not verified&quot;, click <b>Continue</b>.</li>
          <li>Triggers appear within 15 minutes, or click <b>Sync now</b>.</li>
        </ol></section>
        <section id="guide-read" className="scroll-mt-20"><h3>2. Read the dashboard</h3><ul>
          <li><b className="text-red-700">Failed</b> — the latest run failed or timed out. It stays Failed until the next successful run.</li>
          <li><b className="text-emerald-700">Healthy</b> — the latest run completed.</li>
          <li><b>Idle</b> — no run in the last 24 hours (the trigger may be paused, deleted or on a long schedule).</li>
          <li><b>Passed / Failed (24h)</b> — finished runs in the last 24 hours. &quot;N in a row&quot; = consecutive failures.</li>
          <li>Triggers are grouped as <b>Sheet › Project › Function</b>. All blocks start closed; click the arrow next to a sheet or project (or Open all / Close all) to expand it. Status chips on each block show where the problems are. A project shows under its sheet once its script is linked.</li>
          <li>Click an account card to see only that account. Times are in IST; the page refreshes every 30 seconds.</li>
        </ul></section>
        <section id="guide-fix" className="scroll-mt-20"><h3>3. Fix a failing trigger</h3><ol>
          <li>Click <b>Details</b> on the red row.</li>
          <li>Click <b>Execution logs</b> to see the exact error and line (Google does not send the error text to the CRM).</li>
          <li>Click <b>Open script</b> to fix the code, and <b>Open sheet</b> to check the data.</li>
          <li>Optional: <b>Assign developer</b> so everyone knows who owns it. <b>Acknowledge failure</b> marks that someone is on it — the trigger turns Healthy only after a successful run.</li>
        </ol></section>
        <section id="guide-link" className="scroll-mt-20"><h3>4. Link a script (one time per project)</h3>
          <p className="mb-2">Google tells the CRM a project&apos;s name but not its Script ID, so <b>Open script</b> and the sheet name need a one-time link. Standalone scripts are linked automatically.</p><ol>
          <li>In Details, click <b>Execution logs</b> → click the project name.</li>
          <li>Copy the browser address (it contains <code>/projects/…</code>) and paste it into <b>Link this project&apos;s script</b> → <b>Save Script ID</b>.</li>
          <li>Or open the sheet → <b>Extensions → Apps Script → Project Settings</b> (gear icon) → copy <b>Script ID</b>.</li>
          <li>It is saved for every trigger of that project. If Google reports a different project name, the ID is wrong — nothing is linked.</li>
        </ol></section>
        <section id="guide-alerts" className="scroll-mt-20"><h3>5. Alerts, snooze and notes</h3><ul>
          <li><b>Instant email</b> (checked every 15 minutes) when a trigger <b>starts failing</b> or <b>stops running</b>. One email per problem, not one per failed run.</li>
          <li>It goes to the trigger&apos;s <b>assigned developer</b>; if nobody is assigned, to the <b>Alert emails</b> list in Accounts &amp; Projects.</li>
          <li><b className="text-orange-700">Stopped running?</b> — a trigger that normally runs every few minutes/hours has missed about 3 of its usual runs. Check it was not deleted or lost permission.</li>
          <li><b>Slow</b> — recent runs are close to Google&apos;s run-time limit (6 min for Gmail, 30 min for company accounts). Fix it before it times out.</li>
          <li><b>❌ Error from Google</b> (top of Details) — the exact error message and line, read from Google&apos;s &quot;Summary of failures&quot; email in the account&apos;s Gmail. It needs Gmail access (Reconnect and allow &quot;Read your email&quot;). Google sends that email once a day by default: open the script → Triggers → edit the trigger → <b>Failure notification settings: Notify me immediately</b> to see errors within minutes.</li>
          <li><b>💡 Likely cause &amp; quick fix</b> — read from the error message when there is one; otherwise a best guess from the run pattern (how fast it fails, timeouts, overlapping runs, fails only sometimes). Always confirm in Execution logs.</li>
          <li><b>Snooze</b> (in Details) hides a known problem from the top of the list and stops its alerts for 1 hour to 7 days.</li>
          <li><b>Fix notes</b> (in Details) record what went wrong and how it was fixed, so the next person finds the answer quickly.</li>
          <li>The account owner is also emailed when their Google connection stops working or is about to expire, with a reminder to Reconnect.</li>
        </ul></section>
        <section id="guide-issues" className="scroll-mt-20"><h3>6. Issues</h3><ul>
          <li>When a trigger starts failing or stops running, an <b>issue</b> opens automatically with a suggested priority (High: 5+ failures in a row or a frequent trigger stopped; Low: fails only occasionally).</li>
          <li>Move it along in <b>Details → Issue</b>: <b>New → Acknowledged → In Progress → Fix Applied / Monitoring → Resolved</b>, or <b>Ignored</b> for known noise (no alerts). Add a comment with each step.</li>
          <li>After <b>Fix Applied / Monitoring</b>, the card counts successful runs since the fix. If it fails again, the issue reopens to In Progress automatically.</li>
          <li>Issues are never closed automatically — a person resolves them. Every change is kept in the issue history with name and time.</li>
          <li>The <b>Issues</b> tab lists open issues by priority and age; click <b>Open</b> to jump to the trigger.</li>
        </ul></section>
        <section id="guide-csv" className="scroll-mt-20"><h3>7. Bulk link scripts (CSV)</h3><ol>
          <li>Click <b>Download template</b> in Accounts &amp; Projects. Columns: <code>account</code> (the Google account that owns the trigger, already added on this page), <code>script</code> (Script ID or the script editor URL), <code>project_name</code> (optional).</li>
          <li>Choose the file (or paste the rows) and click <b>Preview</b>. Each row shows <b>Will be linked</b>, <b>Already linked</b> or the error to fix.</li>
          <li>Click <b>Import</b>. Google then confirms each script&apos;s name, sheet and functions; large files finish during the next background syncs.</li>
        </ol></section>
        <section id="guide-help" className="scroll-mt-20"><h3>8. Common problems</h3><ul>
          <li><b>&quot;Turn ON Google Apps Script API&quot;</b> — the account owner opens script.google.com/home/usersettings and switches it ON, then clicks Sync now.</li>
          <li><b>&quot;Permission missing or expired&quot;</b> — click <b>Reconnect</b>. While the Google app is in Testing mode, access expires every 7 days.</li>
          <li><b>Connect button is disabled</b> — server setup is incomplete (see section 9).</li>
          <li><b>&quot;Access blocked&quot; / &quot;not a test user&quot;</b> — add the account under Test users in Google Cloud (section 9).</li>
          <li><b>A trigger is missing</b> — it appears after it runs at least once under a connected account.</li>
        </ul></section>
        <section id="guide-admin" className="scroll-mt-20"><h3>9. One-time admin setup (Google Cloud + Vercel)</h3><ol>
          <li>Google Cloud project → <b>Library</b>: enable <b>Google Apps Script API</b> and <b>Google Drive API</b>.</li>
          <li><b>OAuth consent screen</b>: Audience <b>External</b>; add every account under <b>Test users</b>; under Data access add the scopes <code>drive.metadata.readonly</code>, <code>script.processes</code>, <code>script.projects.readonly</code>.</li>
          <li><b>Clients → Create client → Web application</b>; redirect URI: <code className="break-all">{data?.googleSetup.callbackUrl || '<app url>/api/trigger-monitor/callback'}</code></li>
          <li>Vercel → Environment Variables (Production): <code>TRIGGER_MONITOR_GOOGLE_CLIENT_ID</code> and <code>TRIGGER_MONITOR_GOOGLE_CLIENT_SECRET</code>, then redeploy.</li>
          <li>To stop the 7-day expiry, publish the app on the consent screen (Google may ask for verification).</li>
        </ol></section>
      </div>
    </dialog>
  </div>
}

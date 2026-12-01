import { type MonitorState } from './model'
import { fnDashboard } from './fns'
const esc=(v:unknown)=>String(v??'Unknown').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!))
const ist=(s?:string)=>s?new Date(s).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—'
/** Daily digest: failing triggers first, with project/sheet and direct links for the developer. */
export function renderTriggerDigest(state:MonitorState,origin:string,now=Date.now()){
 const rows=fnDashboard(state,now).rows,failing=rows.filter(r=>r.status==='Failed'),active=rows.filter(r=>r.status!=='Idle')
 const ok=rows.reduce((n,r)=>n+r.ok24,0),fail=rows.reduce((n,r)=>n+r.fail24,0)
 const link=(href:string|null,label:string)=>href?`<a style="color:#4338ca;margin-right:14px" href="${esc(href)}">${esc(label)}</a>`:''
 const date=new Date(now).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'})
 const accounts=state.accounts.map(a=>`<p><strong>${esc(a.email)}</strong> — ${a.refreshToken?'Connected':'Not connected'}; ${rows.filter(r=>r.email===a.email).length} triggers; ${failing.filter(r=>r.email===a.email).length} failing${a.syncError?'; '+esc(a.syncError):''}</p>`).join('')
 const section=(r:typeof rows[number])=>`<section style="padding:16px 0;border-bottom:1px solid #e2e8f0"><h3 style="margin:0 0 6px;color:${r.status==='Failed'?'#b91c1c':'#334155'}">${esc(r.status)} · ${esc(r.projectName)} → ${esc(r.functionName)}</h3><p style="margin:0">Account: ${esc(r.email)} · Sheet: ${esc(r.sheetName||'Unknown (register script ID)')}<br>Last run: ${esc(ist(r.lastRunAt))} · Last failure: ${esc(ist(r.lastFailureAt))} · Last success: ${esc(ist(r.lastSuccessAt))}<br>Last 24h: ${r.ok24} passed / ${r.fail24} failed · Consecutive failures: ${r.consecutiveFailures} · Developer: ${esc(r.assignee||'Unassigned')}</p><p style="margin:8px 0 0">${link(r.sheetUrl,'Open sheet')}${link(r.scriptUrl,'Open script')}${link(r.logsUrl,'Execution logs (error details)')}${link(origin+'/settings/automation/trigger-management?trigger='+encodeURIComponent(r.key),'View in CRM')}</p></section>`
 const html=`<!doctype html><html><body style="margin:0;background:#f3f5fa;font:14px/1.6 Arial;color:#182537"><div style="max-width:900px;margin:24px auto;background:white;padding:28px"><h2 style="color:#4338ca;margin-top:0">Kairali · Daily Trigger Health</h2><p>${esc(date)} · Last 24 hours · Times in IST</p><h3>${failing.length} failing · ${active.length} active triggers</h3><p>${ok} passed / ${fail} failed runs · Success: ${ok+fail?(ok/(ok+fail)*100).toFixed(1)+'%':'No finished runs'}</p>${accounts}<hr>${failing.length?failing.map(section).join(''):'<p>✅ No failing triggers.</p>'}<p>${link(origin+'/settings/automation/trigger-management','Open Trigger Management')}</p><p style="color:#64748b">Error messages are not available from Google's API; open Execution logs for the exact error and line.</p></div></body></html>`
 return {html,failures:failing.length,hasData:true}
}

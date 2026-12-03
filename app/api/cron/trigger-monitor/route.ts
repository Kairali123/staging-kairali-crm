import { NextRequest,NextResponse } from 'next/server'
import { secureEqual } from '@/lib/trigger-monitor/security'
import { readMonitor,monitorTransaction } from '@/lib/trigger-monitor/store'
import { scanAccount, syncProcesses, mapProject, syncFailureEmails } from '@/lib/trigger-monitor/google'
import { runAlerts } from '@/lib/trigger-monitor/alerts'
import { syncIssues } from '@/lib/trigger-monitor/issues'
export const runtime='nodejs'
export const maxDuration=300
export async function GET(req:NextRequest){
 if(!process.env.CRON_SECRET||!secureEqual(req.headers.get('authorization')||'',`Bearer ${process.env.CRON_SECRET}`))return NextResponse.json({error:'Unauthorized'},{status:401})
 try{
  const state=await readMonitor()
  // Oldest scan first; bounded work, remaining accounts advance on the next tick.
  const accounts=state.accounts.filter(a=>a.refreshToken).sort((a,b)=>(a.lastScan||'').localeCompare(b.lastScan||'')).slice(0,5)
  let failed=0
  for(const a of accounts)try{await scanAccount(a.email)}catch{failed++}
  // Trigger runs for every connected account, then map up to 10 scripts whose project/sheet is unknown or older than a day.
  const started=Date.now(),connected=state.accounts.filter(a=>a.refreshToken).slice(0,20)
  let synced=0,mapped=0
  for(const a of connected){if(Date.now()-started>200000)break;try{await syncProcesses(a.email,a.processSyncedAt?20:60);synced++}catch{failed++}
   // Error text from Google's failure emails; never fails the run (no Gmail access is recorded on the account).
   if(Date.now()-started<200000)await syncFailureEmails(a.email)}
  const dayAgo=new Date(Date.now()-86400000).toISOString()
  for(const p of state.projects.filter(p=>connected.some(a=>a.email===p.email)&&(!p.mappedAt||p.mappedAt<dayAgo)).slice(0,10)){if(Date.now()-started>240000)break;try{await mapProject(p.email,p.scriptId);mapped++}catch{failed++}}
  await monitorTransaction(s=>{s.heartbeat=new Date().toISOString()})
  // Open issues for new problems, reopen fixes that did not hold.
  await monitorTransaction(s=>{syncIssues(s)})
  // Instant emails: new failures, stopped triggers, broken or expiring Google connections.
  const alerts=await runAlerts().catch(e=>{console.warn('[trigger-alerts]',e);return {sent:0}})
  return NextResponse.json({scanned:accounts.length,synced,mapped,failed,alertsSent:alerts.sent},{headers:{'Cache-Control':'no-store'}})
 }catch{return NextResponse.json({error:'Monitoring storage unavailable'},{status:503})}
}

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { randomBytes } from 'node:crypto'
import { administrator, sameOrigin, privateHeaders, hash, googleConnectionSetup } from '@/lib/trigger-monitor/security'
import { dashboard, emailSchema, googleId, projectKey } from '@/lib/trigger-monitor/model'
import { readMonitor, monitorTransaction } from '@/lib/trigger-monitor/store'
import { scanAccount, syncProcesses, mapProject, syncFailureEmails } from '@/lib/trigger-monitor/google'
import { fnDashboard } from '@/lib/trigger-monitor/fns'
import { STATUSES, PRIORITIES, changeIssue, syncIssues } from '@/lib/trigger-monitor/issues'
import { previewScriptCsv } from '@/lib/trigger-monitor/csv-import'
import { linkProjectRow } from '@/lib/trigger-monitor/projects-table'
export const runtime='nodejs'
export const dynamic='force-dynamic'
export const maxDuration=60
const command=z.discriminatedUnion('action',[
 z.object({action:z.literal('account'),email:emailSchema}),
 z.object({action:z.literal('scan'),email:emailSchema}),
 z.object({action:z.literal('sync'),email:emailSchema}),
 z.object({action:z.literal('project'),email:emailSchema,scriptId:googleId,name:z.string().trim().min(1).max(200),functionName:z.string().regex(/^[\w$]{1,150}$/).optional(),key:z.string().max(700).optional()}),
 z.object({action:z.literal('connector'),key:z.string().max(500)}),
 z.object({action:z.literal('assign'),key:z.string().max(700),assignee:z.union([emailSchema,z.literal('')])}),
 z.object({action:z.literal('acknowledge'),key:z.string().max(700)}),
 z.object({action:z.literal('disconnect'),email:emailSchema}),
 z.object({action:z.literal('note'),key:z.string().max(700),text:z.string().trim().min(1).max(1000)}),
 z.object({action:z.literal('snooze'),key:z.string().max(700),hours:z.number().int().min(0).max(168),reason:z.string().trim().max(200).default('')}),
 z.object({action:z.literal('alerts'),emails:z.array(emailSchema).max(20)}),
 z.object({action:z.literal('issue'),key:z.string().max(700),status:z.enum(STATUSES).optional(),priority:z.enum(PRIORITIES).optional(),note:z.string().trim().max(1000).optional()}),
 z.object({action:z.literal('csvPreview'),csv:z.string().max(500000)}),
 z.object({action:z.literal('csvImport'),csv:z.string().max(500000)}),
])
export async function GET(req: NextRequest) {
 if(!administrator(req))return NextResponse.json({error:'Super administrator access required'},{status:403,headers:privateHeaders})
 try{const googleSetup=googleConnectionSetup(),state=await readMonitor();return NextResponse.json({...dashboard(state),functions:fnDashboard(state).rows,alertEmails:state.alertEmails||[],tokenDays:Number(process.env.TRIGGER_MONITOR_TOKEN_DAYS??7),oauthReady:googleSetup.ready,googleSetup,cronConfigured:Boolean(process.env.CRON_SECRET)},{headers:privateHeaders})}
 catch{return NextResponse.json({error:'Monitoring storage unavailable. Provision the existing email_trigger_state table and check database access.'},{status:503,headers:privateHeaders})}
}
export async function POST(req: NextRequest) {
 const admin=administrator(req)
 if(!admin||!sameOrigin(req))return NextResponse.json({error:'Administrator and same-origin request required'},{status:403,headers:privateHeaders})
 try {
  const raw=await req.text();if(raw.length>600000)return NextResponse.json({error:'Request too large'},{status:413})
  const parsed=command.safeParse(JSON.parse(raw));if(!parsed.success)return NextResponse.json({error:'Invalid monitoring configuration'},{status:400})
  const c=parsed.data
  if(c.action==='scan')return NextResponse.json(await scanAccount(c.email),{headers:privateHeaders})
  if(c.action==='csvPreview'||c.action==='csvImport'){
   const state=await readMonitor(),linked=new Set(state.projects.map(p=>p.key))
   let rows
   try{rows=previewScriptCsv(c.csv,state.accounts.map(a=>a.email),linked)}catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Could not read the CSV'},{status:400,headers:privateHeaders})}
   if(c.action==='csvPreview')return NextResponse.json({rows},{headers:privateHeaders})
   const add=rows.filter(r=>r.status==='new'&&r.scriptId)
   await monitorTransaction(s=>{for(const r of add){const key=projectKey(r.account,r.scriptId!);if(!s.projects.some(p=>p.key===key)&&s.projects.length<1000)s.projects.push({key,email:r.account,scriptId:r.scriptId!,name:r.name||'Apps Script project',discoveredAt:new Date().toISOString()})}})
   // Ask Google for title, sheet and functions now for as many as fit in ~40 s; the 15-minute job does the rest.
   const started=Date.now();let mapped=0
   for(const r of add){if(Date.now()-started>40000)break;await mapProject(r.account,r.scriptId!).then(()=>mapped++).catch(()=>{})}
   return NextResponse.json({added:add.length,mapped,remaining:add.length-mapped,skipped:rows.length-add.length},{headers:privateHeaders})
  }
  if(c.action==='sync'){try{const r=await syncProcesses(c.email,60);await syncFailureEmails(c.email);await monitorTransaction(s=>syncIssues(s));return NextResponse.json(r,{headers:privateHeaders})}catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Sync failed'},{status:502,headers:privateHeaders})}}
  const result=await monitorTransaction(s=>{
   if(c.action==='account') {if(!s.accounts.some(a=>a.email===c.email)){if(s.accounts.length>=50)throw Error('Maximum 50 accounts');s.accounts.push({email:c.email,addedAt:new Date().toISOString()})}return {saved:true}}
   if(c.action==='project') {if(!s.accounts.some(a=>a.email===c.email))throw Error('Add the account first');const key=projectKey(c.email,c.scriptId);if(!s.projects.some(p=>p.key===key)){if(s.projects.length>=1000)throw Error('Maximum 1000 projects');s.projects.push({key,email:c.email,scriptId:c.scriptId,name:c.name,discoveredAt:new Date().toISOString()})}
    // Linked from a trigger's details: bind that function now, so the link holds even before Google confirms it.
    const p=s.projects.find(p=>p.key===key)!;if(c.functionName)p.functions=Array.from(new Set([...(p.functions||[]),c.functionName]))
    return {saved:true}}
   if(c.action==='alerts') {s.alertEmails=[...new Set(c.emails)];return {saved:true}}
   if(c.action==='issue') {const f=s.fns?.find(f=>f.key===c.key);if(!f)throw Error('Trigger not found');changeIssue(f,{status:c.status,priority:c.priority,note:c.note},String(admin.name||admin.email||admin.username||'Admin'));return {saved:true}}
   if(c.action==='note'||c.action==='snooze') {
    const f=s.fns?.find(f=>f.key===c.key);if(!f)throw Error('Trigger not found')
    if(c.action==='note'){f.notes=[{at:new Date().toISOString(),by:String(admin.name||admin.email||admin.username||'Admin'),text:c.text},...(f.notes||[])].slice(0,30);return {saved:true}}
    if(c.hours){f.snoozedUntil=new Date(Date.now()+c.hours*3600000).toISOString();f.snoozeReason=c.reason||undefined}else{delete f.snoozedUntil;delete f.snoozeReason}
    return {saved:true}
   }
   if(c.action==='connector') {const p=s.projects.find(p=>p.key===c.key);if(!p)throw Error('Project not found');const token=randomBytes(32).toString('base64url');p.connectorHash=hash(token);return {token}}
   if(c.action==='disconnect') {const a=s.accounts.find(a=>a.email===c.email);if(a){delete a.refreshToken;delete a.connectedAt;delete a.scanCursor}for(const p of s.projects.filter(p=>p.email===c.email))delete p.connectorHash;return {saved:true}}
   const t=s.triggers.find(t=>t.key===c.key)||s.fns?.find(f=>f.key===c.key);if(!t)throw Error('Trigger not found')
   if(c.action==='assign')t.assignee=c.assignee
   else {t.acknowledgedAt=new Date().toISOString();const f=s.fns?.find(f=>f.key===c.key);if(f?.issue?.status==='New')changeIssue(f,{status:'Acknowledged'},String(admin.name||admin.email||admin.username||'Admin'))}
   return {saved:true}
  })
  // A newly registered script: learn its title, sheet and functions right away (best effort; cron retries).
  if(c.action==='project'){
   await mapProject(c.email,c.scriptId).catch(()=>{})
   const state=await readMonitor(),p=state.projects.find(p=>p.key===projectKey(c.email,c.scriptId))
   // Also record the script in the shared tm_projects table (insert-only; existing rows untouched).
   const projectsTable=await linkProjectRow(p||{scriptId:c.scriptId,name:c.name,email:c.email}).catch(e=>({table:'error' as const,error:e instanceof Error?e.message.slice(0,200):'tm_projects write failed'}))
   if(c.key){
    // Tell the user whether the trigger now resolves to this script (Google may report a different title).
    const row=fnDashboard(state).rows.find(r=>r.key===c.key)
    return NextResponse.json({...result,projectsTable,linked:row?.scriptId===c.scriptId,title:p?.name,sheetName:p?.sheetName,mapError:p?.mapError},{headers:privateHeaders})
   }
   return NextResponse.json({...result,projectsTable},{headers:privateHeaders})
  }
  return NextResponse.json(result,{headers:privateHeaders})
 }catch{return NextResponse.json({error:'Operation could not be completed. Check account/project registration and storage, then retry.'},{status:400,headers:privateHeaders})}
}

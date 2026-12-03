const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),ts=require('typescript'),vm=require('node:vm');
const now=Date.parse('2026-10-05T08:00:00.000Z'),email='sysadmin@example.com',scriptId='script_123456789',triggerId='12345';
const cache={};let apiState,apiWrites=0;
const sandboxEnv={NEXTAUTH_SECRET:'test-only-secret-that-is-longer-than-32-bytes',NEXT_PUBLIC_APP_URL:'https://crm.example.com'};
function load(file){file=path.resolve(file);if(cache[file])return cache[file].exports;const module={exports:{}};cache[file]=module;const req=id=>{
 if(id==='@/lib/authz'||id==='../authz')return {getSessionUser:req=>req.testUser||null};
 if(id==='@/lib/trigger-monitor/store')return {readMonitor:async()=>apiState,monitorTransaction:async fn=>{apiWrites++;return fn(apiState)}};
 if(id==='@/lib/trigger-monitor/google')return {scanAccount:async()=>({discovered:0}),syncProcesses:async()=>({runs:0}),mapProject:async()=>{},syncFailureEmails:async()=>({emails:0,stored:0})};
 if(id.startsWith('@/'))return load(id.slice(2)+'.ts');
 if(id.startsWith('.'))return load(path.resolve(path.dirname(file),id+'.ts'));
 return require(id)};
 const js=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021,esModuleInterop:true}}).outputText;
 vm.runInNewContext(js,{module,exports:module.exports,require:req,process:{...process,env:sandboxEnv},Buffer,URL,console,Date,setTimeout});return module.exports}
const fns=load('lib/trigger-monitor/fns.ts'),m=load('lib/trigger-monitor/model.ts'),security=load('lib/trigger-monitor/security.ts'),mail=load('lib/trigger-monitor/email.ts');
function setup(){const s=m.emptyState();s.accounts=[{email,addedAt:new Date(now).toISOString()}];const p={key:m.projectKey(email,scriptId),email,scriptId,name:'Stock tracker',discoveredAt:new Date(now).toISOString()};s.projects.push(p);m.applyIntake(s,p,inventory(),now);return {s,p}}
function proc(projectName,functionName,processStatus,at){return {projectName,functionName,processStatus,processType:'TIME_DRIVEN',startTime:new Date(at).toISOString(),duration:'1.5s'}}
function inventory(at=now,items=[{triggerId,handler:'syncStock',type:'CLOCK'}]){return {kind:'inventory',email,scriptId,at:new Date(at).toISOString(),triggers:items}}
function execution(status='Success',runId='00000000-0000-4000-8000-000000000001',time=now-5000){return {kind:'execution',email,scriptId,triggerId,runId,startedAt:new Date(time).toISOString(),...(status==='Running'?{}:{finishedAt:new Date(time+1000).toISOString(),durationMs:1000}),status,reason:status==='Failed'?'quota':'none'}}
test('unobserved inventory has Unknown status and no invented success rate',()=>{const {s}=setup(),d=m.dashboard(s,now);assert.equal(d.triggers[0].status,'Unknown');assert.equal(d.triggers[0].successRate,null);assert.equal(d.triggers[0].createdAt,undefined)});
test('replayed start and completion are idempotent; delayed start cannot downgrade success',()=>{const {s,p}=setup();for(const e of [execution('Running'),execution(),execution(),execution('Running')])m.applyIntake(s,p,e,now);assert.equal(s.executions.length,1);assert.equal(s.executions[0].status,'Success')});
test('out-of-order inventory cannot remove or restore newer triggers',()=>{const {s,p}=setup();m.applyIntake(s,p,inventory(now+1000,[]),now+1000);m.applyIntake(s,p,inventory(now),now+1000);assert.ok(s.triggers[0].removedAt)});
test('different account cannot write a project',()=>{const {s,p}=setup();assert.throws(()=>m.applyIntake(s,p,{...inventory(),email:'attacker@example.com'},now),/identity mismatch/)});
test('unknown trigger execution is rejected',()=>{const {s,p}=setup();assert.throws(()=>m.applyIntake(s,p,{...execution(),triggerId:'missing'},now),/inventory/) });
test('failure rate uses completed runs only and stale running becomes unknown',()=>{const {s,p}=setup();m.applyIntake(s,p,execution('Success'),now);m.applyIntake(s,p,execution('Failed','00000000-0000-4000-8000-000000000002',now-3000),now);m.applyIntake(s,p,execution('Running','00000000-0000-4000-8000-000000000003',now-1000),now);const d=m.dashboard(s,now);assert.equal(d.triggers[0].successRate,50);assert.equal(d.triggers[0].status,'Running');assert.equal(m.dashboard(s,now+700000).triggers[0].status,'Unknown')});
test('a later success resolves a failure; acknowledgment alone does not',()=>{const {s,p}=setup();m.applyIntake(s,p,execution('Failed'),now);s.triggers[0].acknowledgedAt=new Date(now).toISOString();assert.equal(m.dashboard(s,now).triggers[0].status,'Failed');m.applyIntake(s,p,execution('Success','00000000-0000-4000-8000-000000000002',now+1000),now+2000);assert.equal(m.dashboard(s,now+2000).triggers[0].status,'Healthy')});
test('old and future telemetry rejected',()=>{const {s,p}=setup();assert.throws(()=>m.applyIntake(s,p,inventory(now+600000),now));assert.throws(()=>m.applyIntake(s,p,execution('Success',undefined,now-31*86400000),now))});
test('completion cannot predate start and duplicate trigger IDs are rejected',()=>{const {s,p}=setup();assert.throws(()=>m.applyIntake(s,p,{...execution(),finishedAt:new Date(now-90000).toISOString()},now));assert.throws(()=>m.applyIntake(s,p,inventory(now+1,[{triggerId,handler:'a',type:'CLOCK'},{triggerId,handler:'b',type:'CLOCK'}]),now))});
test('stale connector never reports healthy',()=>{const {s,p}=setup();m.applyIntake(s,p,execution(),now);assert.equal(m.dashboard(s,now+3*3600000).triggers[0].status,'Unknown')});
test('secrets excluded from dashboard JSON',()=>{const {s,p}=setup();s.accounts[0].refreshToken='secret-refresh';p.connectorHash='secret-hash';const out=JSON.stringify(m.dashboard(s,now));assert.ok(!out.includes('secret-refresh'));assert.ok(!out.includes('secret-hash'));assert.equal(m.dashboard(s,now).accounts[0].connected,true)});
test('encrypted credentials authenticate ciphertext and fail on tampering',()=>{const encrypted=security.encrypt('private-token');assert.ok(!encrypted.includes('private-token'));assert.equal(security.decrypt(encrypted),'private-token');const bytes=Buffer.from(encrypted,'base64url');bytes[15]^=1;assert.throws(()=>security.decrypt(bytes.toString('base64url')))});
test('email escapes metadata, lists failing triggers with sheet/script links',()=>{const {s,p}=setup();p.name='<script>alert(1)</script>';p.sheetId='sheet_123456789';p.sheetName='Stock';fns.ingestProcesses(s,email,[proc('<script>alert(1)</script>','syncStock','FAILED',now-60000)],now);const out=mail.renderTriggerDigest(s,'https://crm.example.com',now);assert.ok(!out.html.includes('<script>'));assert.ok(out.html.includes('&lt;script&gt;'));assert.ok(out.html.includes('https://docs.google.com/spreadsheets/d/sheet_123456789/edit'));assert.ok(out.html.includes('Execution logs'));assert.equal(out.failures,1)});
test('processes: a run is counted once even when re-read, running then finished',()=>{const {s}=setup();const run=proc('Stock tracker','syncStock','RUNNING',now-60000);fns.ingestProcesses(s,email,[run],now);fns.ingestProcesses(s,email,[{...run,processStatus:'COMPLETED'}],now);fns.ingestProcesses(s,email,[{...run,processStatus:'COMPLETED'}],now);const r=fns.fnDashboard(s,now).rows[0];assert.equal(r.ok24,1);assert.equal(r.fail24,0);assert.equal(r.status,'Healthy')});
test('processes: a long gap between syncs never double-counts a re-read run',()=>{const {s}=setup();const run=proc('Stock tracker','syncStock','COMPLETED',now-30*60000);fns.ingestProcesses(s,email,[run],now);/* next sync 3h later re-reads from (now - 40 min) */fns.ingestProcesses(s,email,[run,proc('Stock tracker','syncStock','COMPLETED',now+3600000)],now+3*3600000);assert.equal(fns.fnDashboard(s,now+3*3600000).rows[0].ok24,2)});
test('processes: failed until a later success; acknowledgment alone does not clear it',()=>{const {s}=setup();fns.ingestProcesses(s,email,[proc('Stock tracker','syncStock','FAILED',now-120000),proc('Stock tracker','syncStock','TIMED_OUT',now-60000)],now);let r=fns.fnDashboard(s,now).rows[0];assert.equal(r.status,'Failed');assert.equal(r.consecutiveFailures,2);s.fns[0].acknowledgedAt=new Date(now).toISOString();assert.equal(fns.fnDashboard(s,now).rows[0].status,'Failed');fns.ingestProcesses(s,email,[proc('Stock tracker','syncStock','COMPLETED',now-1000)],now);r=fns.fnDashboard(s,now).rows[0];assert.equal(r.status,'Healthy');assert.equal(r.fail24,2);assert.equal(r.ok24,1)});
test('processes: failing first, idle after 24h, old hours dropped from 24h counts',()=>{const {s}=setup();fns.ingestProcesses(s,email,[proc('A','ok','COMPLETED',now-1000),proc('B','bad','FAILED',now-1000),proc('C','old','COMPLETED',now-25*3600000)],now);const rows=fns.fnDashboard(s,now).rows;assert.equal(rows[0].functionName,'bad');assert.equal(rows.find(r=>r.functionName==='old').status,'Idle');assert.equal(rows.find(r=>r.functionName==='old').ok24,0)});
test('processes: maps to a known script by name+functions, and to account executions page otherwise',()=>{const {s,p}=setup();p.name='Code';p.functions=['syncStock'];p.sheetId='sheet_123456789';s.projects.push({key:m.projectKey(email,'other_script_1'),email,scriptId:'other_script_1',name:'Code',discoveredAt:new Date(now).toISOString(),functions:['other']});fns.ingestProcesses(s,email,[proc('Code','syncStock','COMPLETED',now-1000),proc('Untitled project','x','COMPLETED',now-1000)],now);const rows=fns.fnDashboard(s,now).rows;const mapped=rows.find(r=>r.functionName==='syncStock');assert.equal(mapped.scriptId,scriptId);assert.ok(mapped.sheetUrl.includes('sheet_123456789'));const unmapped=rows.find(r=>r.functionName==='x');assert.equal(unmapped.scriptId,undefined);assert.ok(unmapped.logsUrl.startsWith('https://script.google.com/home/executions'))});
test('intake schema rejects unsafe identifiers and excessive batches',()=>{assert.equal(m.ingestSchema.safeParse({...inventory(),scriptId:'<script>'}).success,false);assert.equal(m.ingestSchema.safeParse({...inventory(),triggers:Array(101).fill({triggerId,handler:'a',type:'CLOCK'})}).success,false)});
test('durable local storage survives reload and never uses local fallback in hosted mode',async()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'trigger-monitor-test-'));sandboxEnv.TRIGGER_MONITOR_TEST_DIR=dir;const store=load('lib/trigger-monitor/store.ts');try{await store.monitorTransaction(s=>s.accounts.push({email:'test@example.com',addedAt:new Date().toISOString()}));assert.ok((await store.readMonitor()).accounts.some(a=>a.email==='test@example.com'));sandboxEnv.VERCEL='1';await assert.rejects(store.readMonitor(),/Shared database/)}finally{delete sandboxEnv.VERCEL;delete sandboxEnv.TRIGGER_MONITOR_TEST_DIR;fs.rmSync(dir,{recursive:true,force:true})}});
const api=load('app/api/trigger-monitor/route.ts'),ingest=load('app/api/trigger-monitor/ingest/route.ts');
function req(body,user,origin='https://crm.example.com'){return {testUser:user,nextUrl:new URL('https://crm.example.com/api/trigger-monitor'),headers:new Headers({origin}),text:async()=>JSON.stringify(body)}}
test('dashboard/API writes require super admin and same origin before storage',async()=>{apiWrites=0;assert.equal((await api.GET(req({},null))).status,403);assert.equal((await api.POST(req({action:'account',email},{role:'admin'}))).status,403);assert.equal((await api.POST(req({action:'account',email},{role:'super_admin'},'https://evil.example'))).status,403);assert.equal(apiWrites,0)});
test('wrong project token cannot ingest; valid telemetry persists',async()=>{const {s,p}=setup();apiState=s;const token='a'.repeat(43);p.connectorHash=security.hash(token);const event=inventory(Date.now());const request={headers:new Headers({authorization:'Bearer '+'b'.repeat(43)}),text:async()=>JSON.stringify(event)};assert.equal((await ingest.POST(request)).status,400);request.headers.set('authorization','Bearer '+token);assert.equal((await ingest.POST(request)).status,200)});
test('connector returns business result and rethrows business failure, without leaking error text',()=>{const gs=fs.readFileSync('docs/trigger-monitor/connector.gs','utf8');const context={console,Date,Utilities:{getUuid:()=> '00000000-0000-4000-8000-000000000001'}};vm.createContext(context);vm.runInContext(gs,context);const events=[];context.crmMonitorIdentity_=()=>({email,scriptId});context.crmMonitorInventory=()=>{};context.crmMonitorDeliver_=e=>events.push({...e});assert.equal(context.crmMonitorRun({triggerUid:'12345'},()=>42),42);assert.equal(events.at(-1).status,'Success');assert.throws(()=>context.crmMonitorRun({triggerUid:'12345'},()=>{throw Error('private-sheet-content')}),/private-sheet-content/);assert.equal(events.at(-1).status,'Failed');assert.ok(!JSON.stringify(events).includes('private-sheet-content'));assert.equal(context.crmMonitorRun(undefined,()=>7),7)});
test('Google setup reports missing prerequisites without exposing secrets',()=>{
 const before={...sandboxEnv};
 try {
  delete sandboxEnv.GOOGLE_CLIENT_ID; delete sandboxEnv.GOOGLE_CLIENT_SECRET;
  const missing=security.googleConnectionSetup();
  assert.equal(missing.ready,false);
  assert.ok(missing.missing.includes('TRIGGER_MONITOR_GOOGLE_CLIENT_ID'));
  assert.equal(missing.callbackUrl,'https://crm.example.com/api/trigger-monitor/callback');
  sandboxEnv.GOOGLE_CLIENT_ID='example-client'; sandboxEnv.GOOGLE_CLIENT_SECRET='private-client-secret';
  assert.equal(security.googleConnectionSetup().ready,true);
  assert.ok(!JSON.stringify(security.googleConnectionSetup()).includes('private-client-secret'));
  sandboxEnv.TRIGGER_MONITOR_GOOGLE_CLIENT_ID='own-client';sandboxEnv.TRIGGER_MONITOR_GOOGLE_CLIENT_SECRET='own-secret';
  assert.equal(security.googleClient().id,'own-client');assert.equal(security.googleClient().secret,'own-secret');
  delete sandboxEnv.TRIGGER_MONITOR_GOOGLE_CLIENT_ID;delete sandboxEnv.TRIGGER_MONITOR_GOOGLE_CLIENT_SECRET;
  assert.equal(security.googleClient().id,'example-client');
  sandboxEnv.NEXTAUTH_SECRET='short';
  assert.equal(security.googleConnectionSetup().ready,false);
  sandboxEnv.NEXT_PUBLIC_APP_URL='not-a-url';
  assert.equal(security.googleConnectionSetup().callbackUrl,null);
 } finally {for(const key of Object.keys(sandboxEnv))delete sandboxEnv[key];Object.assign(sandboxEnv,before)}
});
test('central email configuration seeds one inactive health draft and respects deletion',()=>{
 const {seedTriggerHealthDraft}=load('lib/email-triggers/trigger-health-default.ts');
 const {removeTrigger}=load('lib/email-triggers/delete.ts');
 const {triggerSchema}=load('lib/email-triggers/schema.ts');
 const state={version:1,triggers:[],runs:[]};
 assert.equal(seedTriggerHealthDraft(state,new Date(now)),true);
 const draft=state.triggers[0];
 assert.equal(draft.status,'Draft');assert.equal(draft.to,'');assert.equal(draft.nextRun,null);
 assert.equal(draft.time,'09:00');assert.equal(draft.department,'IT');assert.equal(triggerSchema.safeParse(draft).success,true);
 draft.to='developer@example.com';draft.status='Active';
 assert.equal(seedTriggerHealthDraft(state),false);assert.equal(state.triggers.length,1);assert.equal(draft.to,'developer@example.com');assert.equal(draft.status,'Active');
 removeTrigger(state,draft.id,draft.revision);
 assert.equal(seedTriggerHealthDraft(state),false);assert.equal(state.triggers.length,0);
});
test('linking a Script ID from a trigger binds that trigger even when project names repeat',async()=>{const {s}=setup();apiState=s;fns.ingestProcesses(s,email,[proc('Untitled project','syncA','FAILED',Date.now()-60000),proc('Untitled project','syncB','COMPLETED',Date.now()-60000)],Date.now());s.projects.push({key:m.projectKey(email,'other_script_1'),email,scriptId:'other_script_1',name:'Untitled project',discoveredAt:new Date().toISOString()});const rowKey=fns.fnKey(email,'Untitled project','syncA');const res=await api.POST(req({action:'project',email,scriptId:'linked_script_1',name:'Untitled project',functionName:'syncA',key:rowKey},{role:'super_admin'}));assert.equal(res.status,200);assert.equal((await res.json()).linked,true);const rows=fns.fnDashboard(s).rows;assert.equal(rows.find(r=>r.functionName==='syncA').scriptId,'linked_script_1');assert.equal(rows.find(r=>r.functionName==='syncB').scriptId,undefined)});
const alerts=load('lib/trigger-monitor/alerts.ts');
function runs(fn,n,gapMs,end,status='COMPLETED'){return Array.from({length:n},(_,i)=>proc('Stock tracker',fn,status,end-i*gapMs))}
function connected(s,at){s.accounts[0].refreshToken='x';s.accounts[0].processSyncedAt=new Date(at).toISOString()}
test('stopped trigger becomes Missed only past 3x its usual gap at the last sync, never from sync lag',()=>{const {s}=setup();fns.ingestProcesses(s,email,runs('tick',6,5*60000,now-60*60000),now);connected(s,now-50*60000);assert.notEqual(fns.fnDashboard(s,now).rows[0].status,'Missed');connected(s,now);const r=fns.fnDashboard(s,now).rows[0];assert.equal(r.status,'Missed');assert.equal(r.intervalMs,5*60000);s.accounts[0].syncError='Permission missing';assert.notEqual(fns.fnDashboard(s,now).rows[0].status,'Missed')});
test('slow flag near the run limit; snoozed problems sort below active ones',()=>{const {s}=setup();fns.ingestProcesses(s,email,[{...proc('Stock tracker','long','COMPLETED',now-60000),duration:'1500s'},proc('Stock tracker','bad','FAILED',now-60000),proc('Stock tracker','bad2','FAILED',now-60000)],now);s.fns.find(f=>f.functionName==='bad').snoozedUntil=new Date(now+3600000).toISOString();const rows=fns.fnDashboard(s,now).rows;assert.equal(rows.find(r=>r.functionName==='long').slow,true);assert.equal(rows[0].functionName,'bad2');assert.equal(rows[1].functionName,'bad');assert.equal(rows[1].snoozed,true)});
test('alerts: one email per failure streak, to assignee else defaults; snoozed never alerts',()=>{const {s}=setup();s.alertEmails=['team@example.com'];fns.ingestProcesses(s,email,[proc('Stock tracker','a','FAILED',now-120000),proc('Stock tracker','b','FAILED',now-120000),proc('Stock tracker','c','FAILED',now-120000)],now);s.fns.find(f=>f.functionName==='b').assignee='dev@example.com';s.fns.find(f=>f.functionName==='c').snoozedUntil=new Date(now+3600000).toISOString();let plan=alerts.planAlerts(s,'https://crm.example.com',now,0);assert.equal(JSON.stringify(plan.map(e=>e.to[0]).sort()),JSON.stringify(['dev@example.com','team@example.com']));assert.ok(!JSON.stringify(plan).includes('>c<'));plan.forEach(e=>alerts.applyMarks(s,e.marks));assert.equal(alerts.planAlerts(s,'https://crm.example.com',now,0).length,0);fns.ingestProcesses(s,email,[proc('Stock tracker','a','FAILED',now-60000)],now);assert.equal(alerts.planAlerts(s,'https://crm.example.com',now,0).length,0,'same streak');fns.ingestProcesses(s,email,[proc('Stock tracker','a','COMPLETED',now-30000)],now);fns.ingestProcesses(s,email,[proc('Stock tracker','a','FAILED',now-10000)],now);assert.equal(alerts.planAlerts(s,'https://crm.example.com',now,0).length,1,'new streak')});
test('alerts: broken connection emailed once and cleared on recovery; expiry warned a day ahead',()=>{const {s}=setup();s.accounts[0].refreshToken='x';s.accounts[0].syncError='Permission missing or expired.';s.accounts[0].connectedAt=new Date(now-6.5*86400000).toISOString();let plan=alerts.planAlerts(s,'https://crm.example.com',now,7);assert.equal(plan.length,2);assert.ok(plan.every(e=>e.to.includes(email)));plan.forEach(e=>alerts.applyMarks(s,e.marks));assert.equal(alerts.planAlerts(s,'https://crm.example.com',now,7).length,0);s.accounts[0].syncError=undefined;plan=alerts.planAlerts(s,'https://crm.example.com',now,7);assert.equal(plan.length,1);assert.equal(plan[0].to.length,0);alerts.applyMarks(s,plan[0].marks);assert.equal(s.accounts[0].alertedSyncError,undefined)});
test('API: notes and snooze are saved on the trigger',async()=>{const {s}=setup();apiState=s;fns.ingestProcesses(s,email,[proc('Stock tracker','a','FAILED',Date.now()-60000)],Date.now());const key=fns.fnKey(email,'Stock tracker','a');const admin={role:'super_admin',name:'Asha'};assert.equal((await api.POST(req({action:'note',key,text:'Fixed quota'},admin))).status,200);assert.equal(s.fns[0].notes[0].by,'Asha');assert.equal((await api.POST(req({action:'snooze',key,hours:4,reason:'deploying'},admin))).status,200);assert.ok(Date.parse(s.fns[0].snoozedUntil)>Date.now());assert.equal((await api.POST(req({action:'snooze',key,hours:0},admin))).status,200);assert.equal(s.fns[0].snoozedUntil,undefined)});
test('likely cause: picks the right rule from real run patterns',()=>{
 const rows=()=>fns.fnDashboard(s2,now).rows,s2=setup().s,find=fn=>rows().find(r=>r.functionName===fn).diagnosis.cause;
 const at=(i)=>now-i*30*60000,run=(fn,status,dur,i)=>({...proc('P',fn,status,at(i)),duration:dur===undefined?undefined:dur+'s'});
 fns.ingestProcesses(s2,email,[0,1,2,3].map(i=>run('getDataFromAI','FAILED',2,i)),now);
 fns.ingestProcesses(s2,email,[run('saveConversionToDrive','TIMED_OUT',1800,0),run('saveConversionToDrive','COMPLETED',900,1)],now);
 fns.ingestProcesses(s2,email,[run('sendCallAnalysisToSql','FAILED',undefined,0),run('sendCallAnalysisToSql','COMPLETED',9,1)],now);
 fns.ingestProcesses(s2,email,[0,1,2,3].map(i=>run('forNewCheckInPriceCalculation','FAILED',[14,170,12,30][i],i)),now);
 fns.ingestProcesses(s2,email,[run('flaky','FAILED',40,0),run('flaky','COMPLETED',35,1),run('flaky','COMPLETED',38,2)],now);
 fns.ingestProcesses(s2,email,[0,1,2,3,4].map(i=>({...proc('P','overlap',i?'COMPLETED':'FAILED',now-i*5*60000),duration:'420s'})),now);
 fns.ingestProcesses(s2,email,[run('fine','COMPLETED',3,0)],now);
 assert.match(find('getDataFromAI'),/within seconds/);
 assert.match(find('saveConversionToDrive'),/time limit/);
 assert.match(find('sendCallAnalysisToSql'),/without a duration/);
 assert.match(find('forNewCheckInPriceCalculation'),/every time partway/);
 assert.match(find('flaky'),/only sometimes/);
 assert.match(find('overlap'),/overlap/);
 assert.equal(rows().find(r=>r.functionName==='fine').diagnosis,null);
});
const groups=load('lib/trigger-monitor/dashboard-groups.ts');
test('Sheet › Project › Function: same sheet shares a block, unlinked projects never merge across accounts, worst first',()=>{
 const row=(o)=>({key:o.fn+o.email+(o.scriptId||''),email:o.email||'a@x.com',projectName:o.project,functionName:o.fn,status:o.status||'Healthy',snoozed:!!o.snoozed,scriptId:o.scriptId,sheetId:o.sheetId,sheetName:o.sheetName,sheetUrl:o.sheetId?'https://docs.google.com/spreadsheets/d/'+o.sheetId+'/edit':null,scriptUrl:o.scriptId?'https://script.google.com/home/projects/'+o.scriptId+'/edit':null,ok24:1,fail24:o.status==='Failed'?2:0});
 const g=groups.groupBySheet([
  row({project:'Code',fn:'a',scriptId:'s1',sheetId:'sh1',sheetName:'Leads'}),
  row({project:'Mailer',fn:'b',scriptId:'s2',sheetId:'sh1',sheetName:'Leads',status:'Failed'}),
  row({project:'Untitled project',fn:'c'}),
  row({project:'Untitled project',fn:'d',email:'b@x.com',status:'Missed'}),
  row({project:'Other',fn:'e',status:'Failed',snoozed:true}),
 ]);
 assert.equal(g[0].name,'Leads');assert.equal(g[0].projects.length,2);assert.equal(g[0].projects[0].name,'Mailer');assert.equal(g[0].status,'Failed');assert.equal(g[0].fail24,2);
 assert.equal(g[1].status,'Missed');assert.equal(g.filter(x=>x.name==='Untitled project').length,2,'different accounts stay separate');
 assert.equal(g.find(x=>x.name==='Other').status,'Snoozed');assert.ok(g.findIndex(x=>x.name==='Other')<g.findIndex(x=>x.name==='Untitled project'&&x.status==='Healthy'),'snoozed problem above healthy');
});
const issues=load('lib/trigger-monitor/issues.ts'),csv=load('lib/trigger-monitor/csv-import.ts');
test('issues: open once with suggested priority, reopen after a failed fix, resolved then a new problem opens a new issue, ignored stays quiet',()=>{
 const {s}=setup();const f5=[0,1,2,3,4].map(i=>proc('P','bad','FAILED',now-(i+1)*60000));fns.ingestProcesses(s,email,[...f5,proc('P','flaky','FAILED',now-60000),...[2,3,4,5,6,7,8,9].map(i=>proc('P','flaky','COMPLETED',now-i*60000))],now);
 assert.equal(JSON.stringify(issues.syncIssues(s,now)),JSON.stringify({opened:2,reopened:0}));assert.equal(JSON.stringify(issues.syncIssues(s,now)),JSON.stringify({opened:0,reopened:0}),'idempotent');
 const bad=s.fns.find(f=>f.functionName==='bad'),flaky=s.fns.find(f=>f.functionName==='flaky');assert.equal(bad.issue.priority,'High');assert.equal(flaky.issue.priority,'Low');
 issues.changeIssue(bad,{status:'Fix Applied / Monitoring',note:'Fixed range'},'Asha',now+1000);assert.equal(bad.issue.history[0].by,'Asha');assert.match(bad.issue.history[0].action,/New → Fix Applied/);
 fns.ingestProcesses(s,email,[proc('P','bad','FAILED',now+2000)],now+3000);assert.equal(issues.syncIssues(s,now+3000).reopened,1);assert.equal(bad.issue.status,'In Progress');
 issues.changeIssue(bad,{status:'Resolved'},'Asha',now+4000);assert.ok(bad.issue.resolvedAt);issues.syncIssues(s,now+5000);assert.equal(bad.issue.status,'New','still failing -> new issue');
 issues.changeIssue(flaky,{status:'Ignored'},'Asha',now);issues.syncIssues(s,now+6000);assert.equal(flaky.issue.status,'Ignored');
 assert.throws(()=>issues.changeIssue(flaky,{},'Asha'),/Nothing to change/);
});
test('CSV: flexible headers, URL or ID, unknown account / bad script / duplicate / already linked are reported per row',()=>{
 const text='Owner Email,Script URL,Project\n'+email+',https://script.google.com/home/projects/abcdefghij123/edit,Leads\n'+email+',abcdefghij123,dup\nnobody@x.com,abcdefghij999,\n'+email+',not a script,\n'+email+','+scriptId+',Stock\n';
 const rows=csv.previewScriptCsv(text,[email],new Set([m.projectKey(email,scriptId)]));
 assert.equal(JSON.stringify(rows.map(r=>r.status)),JSON.stringify(['new','error','error','error','exists']));assert.equal(rows[0].scriptId,'abcdefghij123');
 assert.match(rows[1].errors[0],/duplicate/);assert.match(rows[2].errors[0],/not added/);assert.match(rows[3].errors[0],/not a Script ID/);
 assert.throws(()=>csv.previewScriptCsv('script\nx',[email],new Set()),/account/);
 assert.equal(JSON.stringify(csv.parseCsv('a,"b,""c"""\r\n1,2')),JSON.stringify([['a','b,"c"'],['1','2']]));
});
test('API: CSV import links new scripts; issue changes are recorded with the signed-in name',async()=>{
 const {s}=setup();apiState=s;const admin={role:'super_admin',name:'Asha'};
 const res=await api.POST(req({action:'csvImport',csv:'account,script\n'+email+',newscript_123\n'+email+','+scriptId},admin));const body=await res.json();
 assert.equal(res.status,200);assert.equal(body.added,1);assert.equal(body.skipped,1);assert.ok(s.projects.some(p=>p.scriptId==='newscript_123'));
 fns.ingestProcesses(s,email,[proc('P','bad','FAILED',Date.now()-60000)],Date.now());issues.syncIssues(s);
 assert.equal((await api.POST(req({action:'issue',key:fns.fnKey(email,'P','bad'),status:'In Progress',note:'Looking'},admin))).status,200);assert.equal(s.fns[0].issue.status,'In Progress');assert.equal(s.fns[0].issue.history[0].by,'Asha');
});

const fe=load('lib/trigger-monitor/failure-email.ts');
const failureHtml='<table><tr><th>Start</th><th>Function</th><th>Error Message</th><th>Trigger</th><th>End</th></tr><tr><td>10/5/26 1:27:14 PM IST</td><td>syncStock</td><td>TypeError: Cannot read properties of undefined (reading &#39;split&#39;)<br>    at syncStock(SecondStage:59:36)</td><td>time-based</td><td>10/5/26 1:27:18 PM IST</td></tr></table>';
test('failure email: parses the table, IST time and error text; ignores other subjects',()=>{
 assert.equal(fe.parseFailureEmail('Hello',failureHtml),null);
 const rows=fe.parseFailureEmail('Summary of failures for Google Apps Script: Stock tracker',failureHtml);
 assert.equal(rows.length,1);assert.equal(rows[0].projectName,'Stock tracker');assert.equal(rows[0].functionName,'syncStock');
 assert.equal(rows[0].at,'2026-10-05T07:57:14.000Z');assert.ok(rows[0].message.includes("reading 'split'"));assert.equal(fe.errorLocation(rows[0].message),'file SecondStage, line 59');
});
test('failure email: error text shows on the failing trigger, drives the diagnosis, and is stored once',()=>{
 const {s}=setup();fns.ingestProcesses(s,email,[proc('Stock tracker','syncStock','FAILED',now-30*60000)],now);
 const rows=fe.parseFailureEmail('Summary of failures for Google Apps Script: Stock tracker',failureHtml);
 assert.equal(fe.ingestFailures(s,email,rows,new Date(now).toISOString()),1);assert.equal(fe.ingestFailures(s,email,rows,new Date(now).toISOString()),0);
 assert.equal(fe.ingestFailures(s,'other@example.com',rows,new Date(now).toISOString()),0);
 let r=fns.fnDashboard(s,now).rows[0];assert.ok(r.lastError.message.includes('split'));assert.equal(r.diagnosisFromError,true);assert.ok(r.diagnosis.cause.includes('line 59'));
 assert.ok(mail.renderTriggerDigest(s,'https://crm.example.com',now).html.includes('Error from Google'));
 fns.ingestProcesses(s,email,[proc('Stock tracker','syncStock','COMPLETED',now-1000)],now);r=fns.fnDashboard(s,now).rows[0];assert.equal(r.lastError,undefined);
});

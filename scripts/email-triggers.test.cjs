const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),ts=require('typescript'),vm=require('node:vm');
function setup(){const root=fs.mkdtempSync(path.join(os.tmpdir(),'email-trigger-test-')),cache={};function load(file){file=path.resolve(file);if(cache[file])return cache[file].exports;const module={exports:{}};cache[file]=module;const req=id=>{if(id==='@/app/api/lead-loss/route')return {GET:async()=>({ok:true,json:async()=>({live:true,rows:[]})})};if(id.startsWith('@/lib/')&&!id.includes('email-triggers'))return id.includes('marketing-report-email')?{marketingMailConfig:()=>({configured:true})}:{};if(id==='nodemailer')return {};if(id.startsWith('./load-'))return {};if(id.startsWith('.'))return load(path.resolve(path.dirname(file),id+'.ts'));return require(id)};const js=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021,esModuleInterop:true}}).outputText;vm.runInNewContext(js,{module,exports:module.exports,require:req,process:{...process,env:{},cwd:()=>root},Buffer,console,Date,setTimeout});return module.exports}return {load,root,cleanup:()=>fs.rmSync(root,{recursive:true,force:true})}}
const env=setup(),schedule=env.load('lib/email-triggers/schedule.ts');
const base={frequency:'Daily',time:'09:00',custom:'09:00, 13:30, 18:00',interval:'6',weekday:'Monday',monthday:'Last day',timezone:'Asia/Kolkata',start:'2026-09-14',end:''};
test('daily IST schedule and exact-run boundary',()=>{assert.equal(schedule.nextRun(base,Date.parse('2026-09-14T03:29Z')),'2026-09-14T03:30:00.000Z');assert.equal(schedule.nextRun(base,Date.parse('2026-09-14T03:30Z')),'2026-09-15T03:30:00.000Z')});
test('custom times sort and deduplicate; end date stops schedule',()=>{assert.equal(schedule.nextRun({...base,frequency:'Custom',custom:'18:00, 09:00, 13:30, 09:00'},Date.parse('2026-09-14T03:30Z')),'2026-09-14T08:00:00.000Z');assert.equal(schedule.nextRun({...base,end:'2026-09-14'},Date.parse('2026-09-14T03:30Z')),null)});
test('six-hour recurrence anchors to configured start, including overnight',()=>assert.equal(schedule.nextRun({...base,frequency:'Every 6 hours'},Date.parse('2026-09-14T21:30Z')),'2026-09-15T03:30:00.000Z'));
test('monthly last day and weekly recurrence',()=>{assert.equal(schedule.nextRun({...base,frequency:'Monthly'},Date.parse('2026-09-14T03:30Z')),'2026-09-30T03:30:00.000Z');assert.equal(schedule.nextRun({...base,frequency:'Weekly'},Date.parse('2026-09-14T03:30Z')),'2026-09-21T03:30:00.000Z')});
test('invalid dates rejected including non-leap February',()=>{assert.equal(schedule.validDay('2026-02-29'),false);assert.equal(schedule.validDay('2028-02-29'),true);assert.equal(schedule.validDay('2026-13-12'),false)});
async function withRunner(fn){const x=setup();try{const store=x.load('lib/email-triggers/store.ts'),runner=x.load('lib/email-triggers/dispatch.ts');const now=Date.parse('2026-09-14T03:30Z'),trigger={...base,id:'t1',revision:1,name:'Test',status:'Active',nextRun:new Date(now).toISOString(),to:'test@example.com',cc:'',bcc:'',condition:'Always send'};await store.transaction(s=>s.triggers.push(trigger));await fn({store,runner,now})}finally{x.cleanup()}}
test('durable reservation prevents duplicate dispatch across two worker ticks',()=>withRunner(async({store,runner,now})=>{let sends=0;const io={build:async()=>({subject:'s',html:'h',hasData:true}),send:async()=>{sends++;return {accepted:1,rejected:0}}};await runner.dispatchDue(now,io);await runner.dispatchDue(now,io);assert.equal(sends,1);const state=await store.readState();assert.equal(state.runs.length,1);assert.equal(state.runs[0].status,'Accepted');assert.equal(state.triggers[0].nextRun,'2026-09-15T03:30:00.000Z')}));
test('uncertain SMTP pauses trigger and never retries',()=>withRunner(async({store,runner,now})=>{let sends=0;const io={build:async()=>({subject:'s',html:'h',hasData:true}),send:async()=>{sends++;throw Error('timeout')}};await runner.dispatchDue(now,io);await runner.dispatchDue(now+86400000,io);assert.equal(sends,1);assert.equal((await store.readState()).triggers[0].status,'Paused');assert.equal((await store.readState()).runs[0].status,'Unknown')}));
test('pausing during report preparation suppresses delivery',()=>withRunner(async({store,runner,now})=>{let sends=0;await runner.dispatchDue(now,{build:async()=>{await store.transaction(s=>s.triggers[0].status='Paused');return {subject:'s',html:'h',hasData:true}},send:async()=>{sends++;return {accepted:1,rejected:0}}});assert.equal(sends,0);assert.equal((await store.readState()).runs[0].status,'Skipped')}));
test('empty reports skip without sending',()=>withRunner(async({store,runner,now})=>{await store.transaction(s=>s.triggers[0].condition='Only when data is available');let sends=0;await runner.dispatchDue(now,{build:async()=>({hasData:false,html:'',subject:''}),send:async()=>{sends++;return {accepted:1,rejected:0}}});assert.equal(sends,0);assert.equal((await store.readState()).runs[0].status,'Skipped')}));
test.after(()=>env.cleanup());

test('late missed runs skip instead of sending stale email',()=>withRunner(async({store,runner,now})=>{let sends=0;await runner.dispatchDue(now+3600000,{build:async()=>({hasData:true,html:'',subject:''}),send:async()=>{sends++;return {accepted:1,rejected:0}}});assert.equal(sends,0);assert.equal((await store.readState()).runs[0].status,'Skipped')}));
test('report generation failure never reaches SMTP',()=>withRunner(async({store,runner,now})=>{let sends=0;await runner.dispatchDue(now,{build:async()=>{throw Error('data source down')},send:async()=>{sends++;return {accepted:1,rejected:0}}});assert.equal(sends,0);assert.equal((await store.readState()).runs[0].status,'Failed')}));

test('sales-call-audit trigger validates against schema and rejects mismatch',()=>{
  const schema=env.load('lib/email-triggers/schema.ts').triggerSchema;
  const validAuditTrigger={
    ...base,
    name:'Sales Call Audit · Daily HR Email',
    reportId:'sales-call-audit',
    source:'Daily HR Email Template',
    template:'Daily HR Email Template',
    department:'HR',
    company:'All companies',
    to:'ho.hr@kairali.com',
    cc:'',
    bcc:'',
    subject:'[Daily HR Quality Audit Report] - Agent-wise Call Audit ({{report_date}})',
    body:'',
    bodyType:'Full report in email body',
    intro:'',
    closing:'',
    period:'Today',
    reportDetail:'Full report',
    status:'Active',
    attachment:'None',
    mode:'Same email to all recipients',
    condition:'Always send',
    retry:'No retries',
    missed:'Skip missed run',
    replyTo:''
  };
  const res=schema.safeParse(validAuditTrigger);
  assert.equal(res.success,true);

  const mismatched={...validAuditTrigger,source:'Marketing Daily Report'};
  const invalid=schema.safeParse(mismatched);
  assert.equal(invalid.success,false);
});

test('audit template is renamed everywhere yet legacy saved names still validate and normalise',()=>{
  const schema=env.load('lib/email-triggers/schema.ts').triggerSchema,tpl=env.load('lib/email-report-template.ts');
  const NEW='Daily Call Audit Pass/Fail Report Email Template';
  assert.equal(tpl.emailReportTemplates['sales-call-audit'].name,NEW);
  const audit={...base,name:'Audit',reportId:'sales-call-audit',department:'HR',company:'All companies',to:'ho.hr@kairali.com',cc:'',bcc:'',subject:'S',body:'',bodyType:'Full report in email body',intro:'',closing:'',period:'Yesterday',reportDetail:'Full report',status:'Draft',attachment:'None',mode:'Same email to all recipients',condition:'Always send',retry:'No retries',missed:'Skip missed run',replyTo:''};
  for(const name of [NEW,'Daily HR Email Template','Sales Call Audit Report']){
    const r=schema.safeParse({...audit,source:name,template:name});
    assert.equal(r.success,true,name);
    assert.equal(r.data.source,NEW);
    assert.equal(r.data.template,NEW);
  }
  assert.equal(schema.safeParse({...audit,source:'Daily Sales Report Alert',template:'x'}).success,false);
  assert.equal(tpl.canonicalTemplateName('Marketing Daily Report'),'Marketing Daily Report');
});

test('deleting a trigger removes only it, keeps run history and enforces safety checks',()=>{
  const {removeTrigger,auditSeedSuppressed}=env.load('lib/email-triggers/delete.ts');
  const trig=(id,reportId='daily-sales-report',revision=3)=>({id,revision,reportId,name:id});
  const mk=()=>({version:1,triggers:[trig('a'),trig('b','sales-call-audit'),trig('c','sales-call-audit')],runs:[{id:'r1',triggerId:'a',status:'Accepted'}]});

  let s=mk();const removed=removeTrigger(s,'a',3);
  assert.equal(removed.id,'a');assert.equal(JSON.stringify(s.triggers.map(t=>t.id)),'["b","c"]');assert.equal(s.runs.length,1);assert.equal(s.seedSuppressed,undefined);

  s=mk();assert.throws(()=>removeTrigger(s,'zzz'),e=>e.status===404);
  assert.throws(()=>removeTrigger(s,'a',2),e=>e.status===409);assert.equal(s.triggers.length,3);
  s.runs.push({id:'r2',triggerId:'a',status:'Sending'});
  assert.throws(()=>removeTrigger(s,'a'),e=>e.status===409&&/in progress/.test(e.message));assert.equal(s.triggers.length,3);

  // The auto-created audit trigger must not come back after the last audit trigger is deleted.
  s=mk();removeTrigger(s,'b');assert.equal(auditSeedSuppressed(s),false);
  removeTrigger(s,'c');assert.equal(auditSeedSuppressed(s),true);assert.equal(JSON.stringify(s.seedSuppressed),'["sales-call-audit"]');
});

test('doctor report maps every source field, preserves zeroes, and selects all pending rows',()=>{
 const {selectDoctorAssignments,renderDoctorAssignments,DOCTOR_HEADERS,validateDoctorHeaders}=env.load('lib/email-triggers/doctor-assignment.ts');
 const base=Array.from({length:25},(_,i)=>Array.from({length:27},(_,j)=>j===2?'TEST-'+i:j===19?0:'Field '+j));
 const workflow=base.map(()=>{const w=Array(18).fill('');w[0]='23/10/2026';w[6]='Example Doctor';w[12]='Noted';return w});
 const rows=selectDoctorAssignments(base,workflow);assert.equal(rows.length,25);assert.equal(rows[0].row,11);assert.equal(rows[24].row,35);assert.equal(rows[0].values.length,28);assert.equal(rows[0].values[19],'0');
 const h=Array(18).fill('');h[0]='Actual';h[6]='Change The Doctor-\n(If Required)';h[12]='Status';h[17]='Email Send To Doctor for Client Assign';
 validateDoctorHeaders(DOCTOR_HEADERS.slice(0,27),h);assert.throws(()=>validateDoctorHeaders(['Changed',...DOCTOR_HEADERS.slice(1,27)],h),/mapping changed/);
 const html=renderDoctorAssignments(rows.slice(0,1),'2026-10-23');DOCTOR_HEADERS.forEach(label=>assert.ok(html.includes(label)));assert.ok(html.includes('Booking Status'));assert.ok(!html.includes('Preferred Call time'));
 workflow[0][17]='Sent-23-10-2026';workflow[1][12]='Pending';workflow[2][6]='';workflow[3][0]='';assert.equal(selectDoctorAssignments(base,workflow).length,21);
});
test('doctor email escapes data and blocks executable booking URLs',()=>{
 const {selectDoctorAssignments,renderDoctorAssignments}=env.load('lib/email-triggers/doctor-assignment.ts');const row=Array(27).fill('');row[2]='TEST';row[3]='<img src=x onerror=alert(1)>';row[26]='javascript:alert(1)';const w=Array(18).fill('');w[0]='date';w[6]='Doctor';w[12]='Noted';
 const html=renderDoctorAssignments(selectDoctorAssignments([row],[w]),'2026-10-23');assert.ok(html.includes('&lt;img'));assert.ok(!html.includes('<img'));assert.ok(!html.includes('href="javascript:'));
});
test('doctor cutover configuration is paused, idempotent and deletion stays suppressed',()=>{
 const {seedDoctorAssignmentDraft}=env.load('lib/email-triggers/doctor-assignment-default.ts');const schema=env.load('lib/email-triggers/schema.ts').triggerSchema;const {removeTrigger}=env.load('lib/email-triggers/delete.ts');const s={version:1,triggers:[],runs:[]};assert.equal(seedDoctorAssignmentDraft(s,new Date('2026-10-23T04:00Z')),true);const t=s.triggers[0];assert.equal(t.status,'Paused');assert.equal(t.nextRun,null);assert.equal(t.time,'09:30');assert.equal(t.to,'doctor@ktahv.com');assert.equal(schema.safeParse(t).success,true);assert.equal(schema.safeParse({...t,period:'Yesterday'}).success,false);assert.equal(seedDoctorAssignmentDraft(s),false);removeTrigger(s,t.id,t.revision);assert.equal(seedDoctorAssignmentDraft(s),false);
});
test('source acknowledgement happens after provider acceptance and is excluded from SMTP payload',()=>withRunner(async({store,runner,now})=>{
 const events=[];await runner.dispatchDue(now,{build:async()=>({subject:'s',html:'h',hasData:true,afterAccepted:async()=>events.push('mark')}),send:async(_,m)=>{assert.equal(m.afterAccepted,undefined);events.push('send');return {accepted:1,rejected:0}}});assert.deepEqual(events,['send','mark']);assert.equal((await store.readState()).runs[0].status,'Accepted');
}));
test('partial delivery does not mark source and pauses trigger',()=>withRunner(async({store,runner,now})=>{
 let marks=0;await runner.dispatchDue(now,{build:async()=>({subject:'s',html:'h',hasData:true,afterAccepted:async()=>marks++}),send:async()=>({accepted:1,rejected:1})});assert.equal(marks,0);assert.equal((await store.readState()).triggers[0].status,'Paused');
}));
test('source write failure after acceptance pauses without sending again',()=>withRunner(async({store,runner,now})=>{
 let sends=0;const io={build:async()=>({subject:'s',html:'h',hasData:true,afterAccepted:async()=>{throw Error('Source unavailable')}}),send:async()=>{sends++;return {accepted:1,rejected:0}}};await runner.dispatchDue(now,io);await runner.dispatchDue(now+86400000,io);assert.equal(sends,1);assert.equal((await store.readState()).triggers[0].status,'Paused');assert.equal((await store.readState()).runs[0].status,'Unknown');
}));
test('ai-chat-weekly-report trigger auto-seeds active weekly Monday 09:00 IST schedule and stays suppressed after delete',()=>{
 const {seedAiChatWeeklyTrigger}=env.load('lib/email-triggers/ai-chat-weekly-default.ts');
 const schema=env.load('lib/email-triggers/schema.ts').triggerSchema;
 const {removeTrigger}=env.load('lib/email-triggers/delete.ts');
 const s={version:1,triggers:[],runs:[]};
 assert.equal(seedAiChatWeeklyTrigger(s,new Date('2026-11-28T05:30:00Z')),true);
 const t=s.triggers[0];
 assert.equal(t.reportId,'ai-chat-weekly-report');
 assert.equal(t.name,'AI Chat Weekly Consolidated Report · Scheduled email');
 assert.equal(t.frequency,'Weekly');
 assert.equal(t.weekday,'Monday');
 assert.equal(t.time,'09:00');
 assert.equal(t.status,'Active');
 assert.equal(t.to,'director@kairali.com');
 assert.ok(t.cc.includes('sysadmin@kairali.com'));
 assert.equal(schema.safeParse(t).success,true);
 // Next Monday after Saturday 2026-11-28 is Monday 2026-11-30 09:00 IST (03:30 UTC)
 assert.equal(t.nextRun,'2026-11-30T03:30:00.000Z');
 assert.equal(seedAiChatWeeklyTrigger(s),false);
 removeTrigger(s,t.id,t.revision);
 assert.equal(seedAiChatWeeklyTrigger(s),false);
});

test('lead-lost-actual-alert auto-seeds active hourly trigger and stays suppressed after delete',()=>{
 const {seedLeadLostActualTrigger}=env.load('lib/email-triggers/lead-lost-actual-default.ts');
 const schema=env.load('lib/email-triggers/schema.ts').triggerSchema;
 const {removeTrigger}=env.load('lib/email-triggers/delete.ts');
 const s={version:1,triggers:[],runs:[]};
 assert.equal(seedLeadLostActualTrigger(s,new Date('2026-12-10T04:15:00Z')),true);
 const t=s.triggers[0];
 assert.equal(t.reportId,'lead-lost-actual-alert');
 assert.equal(t.name,'Lead Lost Monitor — Daily Actual Lost Alert');
 assert.equal(t.frequency,'Hourly');
 assert.equal(t.interval,'1');
 assert.equal(t.status,'Active');
 assert.equal(t.condition,'Only when data is available');
 assert.equal(t.to,'sysadmin@kairali.com');
 assert.equal(schema.safeParse(t).success,true);
 assert.equal(seedLeadLostActualTrigger(s),false);
 removeTrigger(s,t.id,t.revision);
 assert.equal(seedLeadLostActualTrigger(s),false);
});

test('lead-lost-actual-alert aggregates per-date sources, renders HTML, and deduplicates 1 email per date',async()=>{
 const x=setup();
 try{
  const tpl=x.load('lib/email-triggers/templates/lead-lost-actual-alert.ts');
  const loader=x.load('lib/email-triggers/load-lead-lost-actual.ts');
  const mockRows=[
   {
    date:'2026-12-10',
    company:'Kairali Ayurvedic Product',
    source:'IVR',
    direct:24,medium:24,buffer:18,crm:18,
    directMediumGap:0,unexplainedMediumGap:3,masterCrmLost:0,
    records:[
     {id:'fea89aa9-d797-4807-b592-3ae619308f02',name:'Unnamed lead',phone:'7561817213',email:'',date:'2026-12-10',status:'Lost',mediumBufferLost:true,reason:'No earlier forwarded lead matched'},
     {id:'fa96525c-c644-45c3-ae79-a4078c419183',name:'Unnamed lead',phone:'9537937824',email:'',date:'2026-12-10',status:'Lost',mediumBufferLost:true,reason:'No earlier forwarded lead matched'},
     {id:'1e4d65e3-3acd-4710-8d4d-4be745d495e8',name:'Unnamed lead',phone:'8400990035',email:'',date:'2026-12-10',status:'Lost',mediumBufferLost:true,reason:'No earlier forwarded lead matched'},
     {id:'dup-1',name:'Dup',phone:'9999999999',date:'2026-12-10',status:'Duplicate',expectedDuplicateGap:true},
    ],
   },
   {
    date:'2026-12-10',
    company:'Kairali Ayurvedic Product',
    source:'Others',
    direct:4,medium:0,buffer:0,crm:0,
    directMediumGap:4,unexplainedMediumGap:0,masterCrmLost:0,
    records:[],
   },
   {
    date:'2026-12-09',
    company:'Kairali The Ayurvedic Healing Village',
    source:'Facebook',
    direct:10,medium:10,buffer:9,crm:8,
    directMediumGap:0,unexplainedMediumGap:0,masterCrmLost:1,
    records:[
     {id:'fb-gap3-1',name:'Lead <script>x</script>',phone:'9876543210',date:'2026-12-09',status:'Delayed',masterCrmLost:true},
    ],
   },
  ];

  const pendingFirst=await loader.loadPendingLeadLostDates({
   period:'Today',
   company:'All companies',
   lookbackDays:2,
   at:Date.parse('2026-12-10T05:00:00Z'),
   fetchRows:async()=>mockRows,
  });
  assert.equal(pendingFirst.length,2);
  assert.equal(pendingFirst[0].date,'2026-12-09');
  assert.equal(pendingFirst[0].totalActualLost,1);
  assert.equal(pendingFirst[1].date,'2026-12-10');
  assert.equal(pendingFirst[1].totalActualLost,3);
  assert.equal(pendingFirst[1].affectedSources.length,1);
  assert.equal(pendingFirst[1].affectedSources[0].source,'IVR');
  assert.equal(pendingFirst[1].lostLeads.length,3);

  const subject=tpl.buildLeadLostActualSubject('[Lead Lost Alert] {{report_date}} — {{actual_lost_count}} Actual Lost ({{lost_sources}})',pendingFirst[1],'All companies');
  assert.equal(subject,'[Lead Lost Alert] 2026-12-10 — 3 Actual Lost (Kairali Ayurvedic Product - IVR (3))');

  const html=tpl.buildLeadLostActualAlertEmail(pendingFirst[1],'https://staging-kairali-crm.vercel.app');
  assert.ok(html.includes('Kairali Ayurvedic Product'));
  assert.ok(html.includes('IVR'));
  assert.ok(html.includes('fea89aa9-d797-4807-b592-3ae619308f02'));
  assert.ok(html.includes('/lead-lost-monitor?date=2026-12-10'));

  const htmlEscaped=tpl.buildLeadLostActualAlertEmail(pendingFirst[0],'https://staging-kairali-crm.vercel.app');
  assert.ok(htmlEscaped.includes('&lt;script&gt;'));
  assert.ok(!htmlEscaped.includes('<script>x</script>'));

  // Mark 2026-12-10 as sent -> next run must NOT return 2026-12-10 again (1 email per date)
  await loader.markLeadLostEmailSent(pendingFirst[1],{triggerId:'t-ll',companyScope:'All companies',recipientCount:1,subject});
  const pendingSecond=await loader.loadPendingLeadLostDates({
   period:'Today',
   company:'All companies',
   lookbackDays:2,
   at:Date.parse('2026-12-10T06:00:00Z'),
   fetchRows:async()=>mockRows,
  });
  assert.equal(pendingSecond.length,1);
  assert.equal(pendingSecond[0].date,'2026-12-09');
 }finally{
  x.cleanup();
 }
});

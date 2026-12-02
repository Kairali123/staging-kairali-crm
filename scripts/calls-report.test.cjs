const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript'),Module=require('node:module');
function load(file){const filename=path.resolve(file),m=new Module(filename,module);m.paths=module.paths;m.require=name=>name.startsWith('.')?load(path.resolve(path.dirname(filename),name)+'.ts'):require(name);m._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,filename);return m.exports}

const emp=(company,planned,actual,newPlanned=0,oldPlanned=0,newActual=0,oldActual=0)=>({companyName:company,plannedData:{totalPlannedCalls:planned,breakdown:{newClientCalls:newPlanned,oldClientCalls:oldPlanned}},actualData:{totalActualCalls:actual,breakdown:{newClientCalls:newActual,oldClientCalls:oldActual}}});
const empSplit=(company,planned,dialer,appsheet,session=undefined)=>({companyName:company,plannedData:{totalPlannedCalls:planned,breakdown:{newClientCalls:planned,oldClientCalls:0}},actualData:{totalActualCalls:dialer+appsheet,dialerCalls:dialer,appsheetCalls:appsheet,dialerSession:session,breakdown:{newClientCalls:dialer+appsheet,oldClientCalls:0}}});

const sample={
  '2026-08-04':{'Sadik Rehman':emp('KTAHV',20,25,10,10,15,10)},
  '2026-08-03':{'Sadik Rehman':emp('KTAHV',30,12,20,10,9,3),'Pawan Kamra':emp('K T A H V ',10,0)},
  'not-a-date':{'Ghost':emp('KTAHV',1,1)},
  '2026-09-01':{'Broken Row':{}},
};

const {buildCallsReport,formatWorkDuration,secToClock12}=load('lib/calls-report.ts');

test('calls report: groups per date (sorted), merges per employee-month, normalises company, skips non-date keys',()=>{
  const r=buildCallsReport(sample);
  assert.deepEqual(r.dateGroups.map(g=>g.date),['2026-08-03','2026-08-04','2026-09-01']);
  const first=r.dateGroups[0];
  assert.equal(first.displayDate,'03 Aug 2026');
  assert.equal(first.month,'AUGUST');
  assert.equal(first.totalPlanned,40);
  assert.equal(first.totalActual,12);
  assert.equal(first.totalVariance,-28);
  assert.equal(first.employees.find(e=>e.empName==='Pawan Kamra').company,'KTAHV');
  assert.ok(!JSON.stringify(r).includes('Ghost'));

  const sadik=r.callsData.find(x=>x.empName==='Sadik Rehman'&&x.month==='AUGUST');
  assert.equal(sadik.plannedCalls,50);
  assert.equal(sadik.actualCalls,37);
  assert.equal(sadik.varianceCalls,-13);
  assert.equal(sadik.variancePercent,-26);
  assert.equal(sadik.newClientsActual,24);
  assert.equal(sadik.oldClientsActual,13);
});

test('calls report: aggregates Dialer/AppSheet split and Dialer login + active work duration',()=>{
  const r=buildCallsReport({
    '2026-11-10':{
      'Sadik Rehman':empSplit('KTAHV',40,30,15,{firstLogin:'10:00 AM',lastLogin:'06:00 PM',firstLoginSec:36000,lastLoginSec:64800,activeWorkSec:18000,loginDurationSec:21600}),
      'Harpal Singh':empSplit('KTAHV',35,20,12,{firstLogin:'09:30 AM',lastLogin:'05:30 PM',firstLoginSec:34200,lastLoginSec:63000,activeWorkSec:14400,loginDurationSec:18000}),
    },
    '2026-11-11':{
      'Sadik Rehman':empSplit('KTAHV',40,25,20,{firstLogin:'11:00 AM',lastLogin:'07:00 PM',firstLoginSec:39600,lastLoginSec:68400,activeWorkSec:19800,loginDurationSec:23400}),
      'Harpal Singh':empSplit('KTAHV',35,18,8),
    },
  });
  assert.equal(r.dateGroups.length,2);
  assert.equal(r.dateGroups[0].totalDialer,50);
  assert.equal(r.dateGroups[0].totalAppsheet,27);
  assert.equal(r.dateGroups[0].totalActual,77);
  assert.equal(r.dateGroups[0].totalDialerActiveSec,32400);
  assert.equal(r.dateGroups[0].earliestFirstLogin,'09:30 AM');
  assert.equal(r.dateGroups[0].latestLastLogin,'06:00 PM');

  const sadik=r.callsData.find(x=>x.empName==='Sadik Rehman');
  assert.equal(sadik.dialerCalls,55);
  assert.equal(sadik.appsheetCalls,35);
  assert.equal(sadik.actualCalls,90);
  assert.equal(sadik.dialerActiveSec,37800);
  assert.equal(sadik.dialerLoginDays,2);
  assert.equal(sadik.firstLogin,'10:30 AM');
  assert.equal(sadik.lastLogin,'06:30 PM');
  assert.equal(formatWorkDuration(37800),'10h 30m');
  assert.equal(secToClock12(36000),'10:00 AM');
});

test('calls report: missing or non-numeric fields count as zero and never produce NaN',()=>{
  const r=buildCallsReport({'2026-09-01':{'Broken Row':{},'Text Row':{companyName:'KAPPL',plannedData:{totalPlannedCalls:'abc'},actualData:{totalActualCalls:'7'}}}});
  const [broken,text]=r.dateGroups[0].employees;
  assert.equal(broken.plannedCalls,0);
  assert.equal(broken.variancePercent,0);
  assert.equal(text.plannedCalls,0);
  assert.equal(text.actualCalls,7);
  assert.ok(Object.values(text).every(v=>typeof v!=='number'||Number.isFinite(v)));
});

test('calls report SQL fallback: shows static user-wise planned on current date until auto planned arrives',()=>{
  // Mock ./db so lib/calls-report-sql.ts can be loaded without connecting in unit test
  const filename=path.resolve('lib/calls-report-sql.ts'),m=new Module(filename,module);
  m.paths=module.paths;
  m.require=name=>name==='./db'?{getPool:async()=>({})}:require(name);
  m._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,filename);
  const {CURRENT_DATE_STATIC_PLANNED,resolvePlannedForDate}=m.exports;

  // Verify exact static user-wise values (Pushpanshu 20+20 = 40)
  assert.equal(CURRENT_DATE_STATIC_PLANNED['Sadik Rehman'],56);
  assert.equal(CURRENT_DATE_STATIC_PLANNED['Pushpanshu Kumar (KTAHV)']+CURRENT_DATE_STATIC_PLANNED['Pushpanshu Kumar (KAPPL)'],40);
  assert.equal(CURRENT_DATE_STATIC_PLANNED['Karuna Seth'],56);
  assert.equal(CURRENT_DATE_STATIC_PLANNED['Harpal Singh'],38);
  assert.equal(CURRENT_DATE_STATIC_PLANNED['Zaki Ahmed'],38);
  assert.equal(CURRENT_DATE_STATIC_PLANNED['Levil Kumar'],56);
  assert.equal(CURRENT_DATE_STATIC_PLANNED['Dr. Leitanthem Niru Devi'],56);

  // Current date without auto planned -> uses static fallback
  assert.deepEqual(resolvePlannedForDate('Sadik Rehman','2026-11-30','2026-11-30',undefined),{total:56,nbd:0,old:0});
  assert.deepEqual(resolvePlannedForDate('Harpal Singh','2026-11-30','2026-11-30',{total:0,nbd:0,old:0}),{total:38,nbd:0,old:0});

  // Current date once auto planned arrives -> auto value replaces static fallback
  assert.deepEqual(resolvePlannedForDate('Sadik Rehman','2026-11-30','2026-11-30',{total:50,nbd:25,old:25}),{total:50,nbd:25,old:25});

  // Historical / non-current date without auto planned -> remains 0 (untouched)
  assert.deepEqual(resolvePlannedForDate('Sadik Rehman','2026-11-29','2026-11-30',undefined),{total:0,nbd:0,old:0});

  // Verify Dialer campaign string normalization (explicit names, pipe/comma lists, legacy 7-digit IDs, Indian commas)
  const {parseDialerCampaigns}=m.exports;
  assert.deepEqual(
    parseDialerCampaigns('1952069 - KTAHV SALES | 2304280 - INTERNATIONAL KTAHV NBD B2C SALES'),
    ['KTAHV SALES','INTERNATIONAL KTAHV NBD B2C SALES']
  );
  assert.deepEqual(
    parseDialerCampaigns('1602189 - VILLARAAG NBD SALES , 1952069 - KTAHV SALES'),
    ['VILLARAAG NBD SALES','KTAHV SALES']
  );
  assert.deepEqual(
    parseDialerCampaigns('1,95,20,69,53,60,814'),
    ['KTAHV SALES','COLD CALLING']
  );
  assert.deepEqual(parseDialerCampaigns('Campaigns'),[]);
});

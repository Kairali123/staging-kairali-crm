// node --test scripts/dialshree-hopper.test.cjs — DialShree buckets: Sent = Received + Hopper Pending + Critical Lost.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript'),vm=require('node:vm');
const cache={};
function load(file){file=path.resolve(file);if(cache[file])return cache[file].exports;const module={exports:{}};cache[file]=module;
 const req=id=>id.startsWith('@/')?load(id.slice(2)+'.ts'):id.startsWith('.')?load(path.resolve(path.dirname(file),id+'.ts')):require(id);
 const js=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021,esModuleInterop:true}}).outputText;
 vm.runInNewContext(js,{module,exports:module.exports,require:req,process,console,Date,Intl,Map,Set});return module.exports}
const ds=load('lib/dialshree-lead-lost.ts'),reason=load('lib/dialshree-lead-reason.ts'),hop=load('lib/dialshree-hopper.ts');

const sent=(id,dialer,ts)=>({sent_row_id:id,enquiry_id:'E'+id,name_of_client:'C'+id,mobile:'9'+id,email_id:'',subjects:'',company:'KTAHV',data_source:'x',campaign_name:'',generate_timestamp:ts,response_result:JSON.stringify({status:true,lead_id:dialer})});
const log=(enq,ts,disp)=>({sl_no:1,lead_id:enq,actual_time:ts,Timestamp:ts,Full_Disposition:disp});
function pool(hopperRows,extraLogs=[]){return {execute:async sql=>{
 if(sql.includes('dialshree_kairali_sent'))return [[sent(1,'D1','2026-11-01 10:00:00'),sent(2,'D2','2026-11-01 11:00:00'),sent(3,'D3','2026-11-01 12:00:00'),sent(4,'D4','2026-11-01 13:00:00'),sent(5,'D5','2026-11-01 14:00:00')]];
 if(sql.includes('lead_fms'))return [[log('E1','2026-11-01 10:30:00','Cold'),log('E2','2026-11-01 11:30:00','Busy Auto'),log('E3','2026-11-01 12:30:00','Meeting-Followup-Negotiation'),...extraLogs]];
 if(sql.includes(ds.HOPPER_TABLE)){if(hopperRows===null)throw Error("Table doesn't exist");return [hopperRows]}
 throw Error('unexpected '+sql)}}}

test('buckets: final call = Received, hopper x = Received, hopper other = Hopper Pending, not in hopper = Critical Lost',async()=>{
 const r=await ds.reconcileDialShree(pool([{lead_id:'D2',status:'NEW',created_at:'2026-12-03 10:00:00'},{lead_id:'D3',status:'X',created_at:'2026-12-03 10:00:00'},{lead_id:'D1',status:'NEW',created_at:'2026-12-03 10:00:00'}]),'2026-11-01','2026-11-02','2026-11-01');
 const t=r.totals;assert.equal(t.sent,5);assert.equal(t.found,2);assert.equal(t.foundViaHopper,1);assert.equal(t.hopperPending,1);assert.equal(t.criticalLost,2);
 assert.equal(t.found+t.hopperPending+t.criticalLost,t.sent);assert.equal(r.hopper.rows,3);
 const pub=Object.fromEntries(r.leads.map(l=>[l.dialer_lead_id,ds.toPublicLead(l)]));
 assert.equal(pub.D1.status,'FOUND');assert.equal(pub.D1.receivedViaHopper,false); // a final call wins over the hopper row
 assert.equal(pub.D2.retryStage,'HOPPER_PENDING');assert.ok(reason.leadReason(pub.D2).includes('HOPPER PENDING'));
 assert.equal(pub.D3.status,'FOUND');assert.equal(pub.D3.receivedViaHopper,true);assert.ok(reason.leadReason(pub.D3).includes('RECEIVED'));
 assert.equal(pub.D4.retryStage,'CRITICAL_LOST');assert.ok(reason.leadReason(pub.D4).includes('CRITICAL LOST'));
});
test('a call for the lead id counts even when its time is before the send (actual_time shifted 10h30 early)',async()=>{
 // Real case SukIri0003532-15Jul2026/3: sent 09:34, completed call actual_time 00:44 / Timestamp 11:14 the same day.
 const shifted={...log('E5','2026-11-01 03:30:00','Transfer To Harpal Singh'),Timestamp:'2026-11-01 14:00:00'};
 const r=await ds.reconcileDialShree(pool([],[shifted]),'2026-11-01','2026-11-02','2026-11-01');
 const pub=Object.fromEntries(r.leads.map(l=>[l.dialer_lead_id,ds.toPublicLead(l)]));
 assert.equal(pub.D5.status,'FOUND');assert.equal(pub.D5.retryStage,null);
 assert.equal(r.totals.criticalLost,3); // D2, D3, D4 (empty hopper, no final call); D5 no longer counted
});
test('missing hopper table: every unresolved lead is Critical Lost, nothing crashes',async()=>{
 const t=(await ds.reconcileDialShree(pool(null),'2026-11-01','2026-11-02','2026-11-01')).totals;
 assert.equal(t.found,1);assert.equal(t.hopperPending,0);assert.equal(t.criticalLost,4);
});
test('hopper file headers map to table columns; Lead ID and Status are required',()=>{
 const m=hop.mapHeaders(['Order','Lead ID','List ID','Phone','Status','Called Count','Vendor Lead Code','Entry Date','Last Call Time']);
 assert.equal(m[0],'Order');assert.equal(m[2],'Lead ID');assert.equal(m[7],'Status');assert.equal(m[8],'Called Count');assert.equal(m[10],'Vendor Lead Code');assert.equal(m[14],'Last Call Time');assert.equal(m[1],undefined);
 assert.throws(()=>hop.mapHeaders(['Lead ID','Phone']),/Status/);
});

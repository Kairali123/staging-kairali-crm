import nodemailer from 'nodemailer'
import { randomUUID } from 'node:crypto'
import { marketingMailConfig } from '@/lib/marketing-report-email'
import { scopedEmployees } from '@/lib/daily-sales-calling'
import { exportSalesHTML, buildSalesDonutSvg } from '@/lib/daily-sales-report'
import { reportExportHTML } from '@/lib/marketing-daily-report'
import { loadScheduledSales } from './load-sales'
import { loadScheduledMarketing } from './load-marketing'
import { loadScheduledCrr } from './load-crr-report'
import { exportCrrReportHTML } from '@/lib/ktahv-crr-report'
import { buildKserveLostAlertEmail } from './templates/kserve-lead-lost-alert'
import { buildPIReviewAlertEmail } from './templates/booking-pi-review-alert'
import { loadBookingPIReviewAlertData } from './load-booking-pi-review'
import { localDay, nextRun } from './schedule'
import { transaction } from './store'
import type { Trigger, Run } from './schema'
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!))
export async function buildEmail(t:Trigger,at:number){
 let date=localDay(at,'Asia/Kolkata');if(t.period==='Yesterday')date=new Date(Date.parse(date+'T00:00:00Z')-86400000).toISOString().slice(0,10);if(t.period==='Selected date')date=t.previewDate!
 const replace=(s:string)=>s.replaceAll('{{report_date}}',date).replaceAll('{{company_name}}',t.company).replaceAll('{{recipient_name}}','Team')
 let afterAccepted:(()=>Promise<void>)|undefined
 let messages:Array<{subject:string;html:string;attachments?:any[];afterAccepted?:()=>Promise<void>}>|undefined
 let html='',hasData=true,attachments:any[]|undefined,donutSvg:string|null=null
 if(t.bodyType==='Full report in email body'){
  let reportTitle='Daily Report'
  let reportSlug='Daily-Report'
  if(t.reportId==='client-assigned-doctor-report'){
   const {loadDoctorAssignments,acknowledgeDoctorAssignments}=await import('./load-doctor-assignments')
   const {renderDoctorAssignments}=await import('./doctor-assignment')
   const rows=await loadDoctorAssignments()
   html=renderDoctorAssignments(rows,date);hasData=rows.length>0
   reportTitle='Client Assigned to Doctor Reports';reportSlug='Doctor-Assignments'
   afterAccepted=()=>acknowledgeDoctorAssignments(rows,date)
  }
  else if(t.reportId==='daily-sales-report'){
   reportTitle=t.company==='KTAHV'?'KTAHV Daily Sales Report':'Daily Sales Report'
   reportSlug=t.company==='KTAHV'?'KTAHV-Daily-Sales-Report':'Daily-Sales-Report'
   const report=await loadScheduledSales(date);const scope=t.company==='All companies'?'ALL':t.company==='VILARAAG'?'VILLARAAG':t.company;hasData=report.rows.some(r=>scope==='ALL'||r.company===scope)||scopedEmployees(report.calling,scope).length>0;html=exportSalesHTML(report,scope);donutSvg=buildSalesDonutSvg(report,scope)||null
  }
  else if(t.reportId==='sales-call-audit'){
   reportTitle='Sales Call Audit Report'
   reportSlug='Sales-Call-Audit-Report'
   const {buildSalesCallAuditReport}=await import('@/lib/sales-call-audit-report');const {renderAuditReportEmail}=await import('@/lib/sales-call-audit-email-render');const {data}=await buildSalesCallAuditReport(date);hasData=data.employees.length>0;const rendered=renderAuditReportEmail({date:data.auditDate,displayDate:data.displayDate,metrics:data.metrics,employees:data.employees});html=rendered.html
  }
  else if(t.reportId==='ktahv-crr-process-report-alert'){
   reportTitle='KTAHV CRR Process Report'
   reportSlug='KTAHV-CRR-Process-Report'
   const report=await loadScheduledCrr(date);hasData=report.chartData.totalActive>0||report.dailyDoneReport.totals.some(c=>c>0);html=exportCrrReportHTML(report,t.company)
  }
  else if(t.reportId==='marketing-daily-report'){
   reportTitle='Marketing Daily Report'
   reportSlug='Marketing-Daily-Report'
   const report=await loadScheduledMarketing(date);const scope=t.company==='All companies'?'all':t.company,selected=report.companies.filter(c=>scope==='all'||c.name===scope);hasData=selected.some(c=>c.totalLeads||c.totalSpend||c.sale);html=reportExportHTML(date,report,{scope,expanded:t.reportDetail==='Include source-wise details'?selected.flatMap(c=>[c.name+'-leads',c.name+'-sales']):[]})
  }
  else if(t.reportId==='kserve-lead-lost-alert'){
   reportTitle='KServe Lead Lost Alert'
   reportSlug='KServe-Lead-Lost-Alert'
   const pool=await (await import('@/lib/db')).getPool()
   const connection=await pool.getConnection()
   try {
    const [settingsRows]: any = await connection.execute(
     `SELECT lost_days FROM kserve_settings WHERE id = 1`
    )
    const lostDays: number = settingsRows?.[0]?.lost_days ?? 5
    const { getKserveReconciledLostLeads } = await import('@/lib/kserve-reconciliation');
    const { leads, stats } = await getKserveReconciledLostLeads({ minDays: lostDays });
    hasData = leads && leads.length > 0;
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    html = buildKserveLostAlertEmail(leads, stats, appUrl);
   } finally {
    connection.release()
   }
  }
  else if(t.reportId==='dialshree-lead-lost-alert'){
   reportTitle='DialShree Lead Lost Alert'
   reportSlug='DialShree-Lead-Lost-Alert'
   const appUrl=process.env.NEXT_PUBLIC_APP_URL||'https://staging-kairali-crm.vercel.app'
   const {loadDialShreeLostAlertData,buildDialShreeLostAlertEmail,buildDialShreeLostExcel,dialShreeLostExcelFilename}=await import('./templates/dialshree-lead-lost-alert')
   const data=await loadDialShreeLostAlertData(date)
   hasData=data.leads.length>0
   html=buildDialShreeLostAlertEmail(data,appUrl)
   attachments=[{filename:dialShreeLostExcelFilename(data),content:await buildDialShreeLostExcel(data),contentType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}]
  }
  else if(t.reportId==='booking-pi-review-alert'){
   reportTitle='Booking PI Review Alert'
   reportSlug='Booking-PI-Review-Alert'
   const appUrl=process.env.NEXT_PUBLIC_APP_URL||'http://localhost:3000'
   const alertData=await loadBookingPIReviewAlertData(date,appUrl)
   // Always send — the email itself shows the summary (all done or pending)
   hasData=alertData.totalPIs>0
   html=buildPIReviewAlertEmail(alertData)
  }
  else if(t.reportId==='trigger-health-digest'){
   const {readMonitor}=await import('@/lib/trigger-monitor/store')
   const {renderTriggerDigest}=await import('@/lib/trigger-monitor/email')
   const {appOrigin}=await import('@/lib/trigger-monitor/security')
   const digest=renderTriggerDigest(await readMonitor(),appOrigin(),at)
   html=digest.html;hasData=true;reportTitle='Daily Trigger Health';reportSlug='Trigger-Health'
  }
  else if(t.reportId==='morning-lead-allocation'){
   reportTitle='Morning Lead Allocation Alert'
   reportSlug='Morning-Lead-Allocation-Alert'
   const { buildAssignmentSnapshot } = await import('@/lib/morning-lead-allocation')
   const { renderAllocationSnapshotEmail } = await import('@/lib/morning-allocation-email')
   const summary = await buildAssignmentSnapshot()
   hasData = summary.totalLeads > 0
   html = renderAllocationSnapshotEmail(summary).html
  }
  else if(t.reportId==='ktahv-pending-aging-alert'){
   reportTitle='KTAHV Pending Stage Aging Alert'
   reportSlug='KTAHV-Pending-Stage-Aging-Alert'
   const appUrl=process.env.NEXT_PUBLIC_APP_URL||'http://localhost:3000'
   const {loadPendingAgingEmailData,buildPendingAgingAlertEmail}=await import('./templates/pending-aging-alert')
   const agingData=await loadPendingAgingEmailData(appUrl)
   hasData=agingData.summary.total>0
   html=buildPendingAgingAlertEmail(agingData)
  }
  else if(t.reportId==='ktahv-daily-sales-report'){
   reportTitle='KTAHV Monthly Sales Report – Daily Progress'
   reportSlug='KTAHV-Monthly-Sales-Report-Daily-Progress'
   const appUrl=process.env.NEXT_PUBLIC_APP_URL||'http://localhost:3000'
   try{
     const res=await fetch(`${appUrl}/api/ktahv-daily-sales-report?date=${date}`, { headers: { 'x-internal-report': '1' } })
     const data=res.ok?await res.json():null
     const {exportKtahvDailySalesHTML}=await import('@/lib/ktahv-daily-sales-report')
     if(data){html=exportKtahvDailySalesHTML(data);hasData=true}
     else{const report=await loadScheduledSales(date);html=exportSalesHTML(report,'KTAHV');hasData=true}
   }catch{
     const report=await loadScheduledSales(date);html=exportSalesHTML(report,'KTAHV');hasData=true
   }
  }
  else if(t.reportId==='riya-sharma-ai-report'){
   reportTitle='KTAHV - Riya Sharma AI | Daily Data Analysis Report'
   reportSlug='KTAHV-Riya-Sharma-AI-Daily-Report'
   const { loadRiyaSharmaReportData, renderRiyaSharmaEmailHtml } = await import('@/lib/riya-sharma-report')
   const reportData = await loadRiyaSharmaReportData(date)
   hasData = reportData.totalComplaints > 0 || reportData.allRecordsCount > 0
   html = renderRiyaSharmaEmailHtml(reportData, t.intro, t.closing)
  }
  else if(t.reportId==='website-enquiry-alert'){
   reportTitle='Website Lead & Online PPC Enquiry Alert'
   reportSlug='Website-Lead-Online-PPC-Enquiry-Alert'
   const appUrl=process.env.NEXT_PUBLIC_APP_URL||'http://localhost:3000'
   const {buildWebsiteEnquiryAlertEmail,getSampleEnquiryData}=await import('./templates/website-enquiry-alert')
   const enquiryData=getSampleEnquiryData(t.company,appUrl)
   hasData=true
   html=buildWebsiteEnquiryAlertEmail(enquiryData)
  }
  else if(t.reportId==='kserve-daily-call-audit-feedback-alert'){
   reportTitle='Kserve Daily call Audit Feedback Alert'
   reportSlug='Kserve-Daily-Call-Audit-Feedback-Alert'
   const appUrl=process.env.NEXT_PUBLIC_APP_URL||'https://staging-kairali-crm.vercel.app'
   const {loadPendingKserveFeedbacks,markKserveFeedbackEmailSent}=await import('./load-kserve-feedback')
   const {buildKserveFeedbackAlertEmail,buildKserveFeedbackSubject}=await import('./templates/kserve-daily-call-audit-feedback-alert')
   const pending=await loadPendingKserveFeedbacks({sinceDate:t.start,company:t.company,limit:50})
   hasData=pending.length>0
   const pNote=(s:string)=>(s||'').trim()?'<div style="padding:18px 24px;white-space:pre-wrap;font:14px/1.8 Arial">'+esc(replace(s))+'</div>':''
   const recipientCount=[t.to,t.cc,t.bcc].flatMap(x=>x.split(',').filter(y=>y.trim())).length
   messages=pending.map(item=>{
    const itemSubject=buildKserveFeedbackSubject(t.subject,item,date,t.company)
    let itemHtml=buildKserveFeedbackAlertEmail(item,appUrl)
    itemHtml=itemHtml.includes('<!--email-intro-->')
     ?itemHtml.replace('<!--email-intro-->',()=>pNote(t.intro)).replace('<!--email-closing-->',()=>pNote(t.closing))
     :itemHtml.replace(/(<body[^>]*>)/,'$1'+pNote(t.intro)).replace('</body>',pNote(t.closing)+'</body>')
    return {
     subject:itemSubject,
     html:itemHtml,
     afterAccepted:()=>markKserveFeedbackEmailSent(item,{triggerId:t.id,recipientCount,subject:itemSubject}),
    }
   })
   html=messages[0]?.html||''
  }
  else if(t.reportId==='ai-chat-weekly-report'){
   reportTitle='AI Chat Weekly Consolidated Report'
   reportSlug='AI-Chat-Weekly-Consolidated-Report'
   const appUrl=process.env.NEXT_PUBLIC_APP_URL||'https://staging-kairali-crm.vercel.app'
   const {loadAiChatReportData,renderAiChatWeeklyEmailHtml}=await import('@/lib/ai-chat-reports')
   const reportData=await loadAiChatReportData({endDate:date,days:7,company:t.company,recordLimitPerBot:20})
   hasData=reportData.totals.allChatsCombined>0||reportData.totals.totalConversions>0
   html=renderAiChatWeeklyEmailHtml(reportData,{appUrl,includeDetails:t.reportDetail!=='Summary only'})
  }
  else if(t.reportId==='lead-lost-actual-alert'){
   reportTitle='Lead Lost Monitor — Daily Actual Lost Alert'
   reportSlug='Lead-Lost-Actual-Alert'
   const appUrl=process.env.NEXT_PUBLIC_APP_URL||'https://staging-kairali-crm.vercel.app'
   const {loadPendingLeadLostDates,markLeadLostEmailSent}=await import('./load-lead-lost-actual')
   const {buildLeadLostActualAlertEmail,buildLeadLostActualSubject}=await import('./templates/lead-lost-actual-alert')
   const pending=await loadPendingLeadLostDates({
    period:t.period,
    selectedDate:t.previewDate,
    sinceDate:t.start,
    company:t.company,
    lookbackDays:2,
    at,
   })
   hasData=pending.length>0
   const pNote=(s:string,summaryDate:string)=>(s||'').trim()?'<div style="padding:18px 24px;white-space:pre-wrap;font:14px/1.8 Arial">'+esc(s.replaceAll('{{report_date}}',summaryDate).replaceAll('{{company_name}}',t.company).replaceAll('{{recipient_name}}','Team'))+'</div>':''
   const recipientCount=[t.to,t.cc,t.bcc].flatMap(x=>x.split(',').filter(y=>y.trim())).length
   messages=pending.map(summary=>{
    const itemSubject=buildLeadLostActualSubject(t.subject,summary,t.company)
    let itemHtml=buildLeadLostActualAlertEmail(summary,appUrl,{includeDetails:t.reportDetail!=='Summary only'})
    itemHtml=itemHtml.includes('<!--email-intro-->')
     ?itemHtml.replace('<!--email-intro-->',()=>pNote(t.intro,summary.date)).replace('<!--email-closing-->',()=>pNote(t.closing,summary.date))
     :itemHtml.replace(/(<body[^>]*>)/,'$1'+pNote(t.intro,summary.date)).replace('</body>',pNote(t.closing,summary.date)+'</body>')
    return {
     subject:itemSubject,
     html:itemHtml,
     afterAccepted:()=>markLeadLostEmailSent(summary,{triggerId:t.id,companyScope:t.company,recipientCount,subject:itemSubject}),
    }
   })
   html=messages[0]?.html||''
  }
  else if(t.reportId==='ktahv-weekly-booking-audit'){
   reportTitle='KTAHV Weekly Booking Audit Report'
   reportSlug='KTAHV-Weekly-Booking-Audit-Report'
   const appUrl=process.env.NEXT_PUBLIC_APP_URL||'https://staging-kairali-crm.vercel.app'
   const {getPool}=await import('@/lib/db')
   const {computeWeeklyAudit}=await import('@/lib/weekly-booking-audit')
   const {subtractIstDays}=await import('@/lib/ht-automation')
   const {buildWeeklyBookingAuditEmail}=await import('./templates/weekly-booking-audit')
   const fromDate=subtractIstDays(date,6)
   const audit=await computeWeeklyAudit(await getPool(),fromDate,date)
   hasData=audit.kpis.placed>0||audit.kpis.cancelled>0||audit.kpis.approvalRequests>0
   html=buildWeeklyBookingAuditEmail(audit,appUrl)
  }
  else{
   throw new Error(`Unhandled email trigger report template: "${t.reportId}"`)
  }
  const p=(s:string)=>(s||'').trim()?'<div style="padding:18px 24px;white-space:pre-wrap;font:14px/1.8 Arial">'+esc(replace(s))+'</div>':''
  // Reports with in-layout markers keep the note inside their centered column; others get it around <body>.
  if(!messages){
   html=html.includes('<!--email-intro-->')?html.replace('<!--email-intro-->',()=>p(t.intro)).replace('<!--email-closing-->',()=>p(t.closing)):html.replace(/(<body[^>]*>)/,'$1'+p(t.intro)).replace('</body>',p(t.closing)+'</body>')
  }
  // booking-pi-review-alert and kserve-lead-lost-alert and sales-call-audit skip JPEG rendering — they use inline HTML tables
  if(t.reportId!=='client-assigned-doctor-report'&&t.reportId!=='trigger-health-digest'&&t.reportId!=='sales-call-audit'&&t.reportId!=='kserve-lead-lost-alert'&&t.reportId!=='dialshree-lead-lost-alert'&&t.reportId!=='kserve-daily-call-audit-feedback-alert'&&t.reportId!=='booking-pi-review-alert'&&t.reportId!=='ktahv-daily-sales-report'&&t.reportId!=='riya-sharma-ai-report'&&t.reportId!=='website-enquiry-alert'&&t.reportId!=='ai-chat-weekly-report'&&t.reportId!=='lead-lost-actual-alert'&&t.reportId!=='ktahv-weekly-booking-audit'){
   try{
    const {renderJPEG}=await import('@/lib/whatsapp-triggers/render')
    if(typeof renderJPEG==='function'){
     const image=await renderJPEG(html)
     if(image&&image.length>0){
      attachments=[{filename:`${reportSlug}-${date}.jpg`,content:image,cid:'report-image'}]
      html=`<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;padding:16px;background:#f4f6fc;font-family:Arial,sans-serif;"><div style="max-width:1344px;margin:0 auto;text-align:center;"><img src="cid:report-image" alt="${esc(reportTitle)}" style="width:100%;max-width:1344px;height:auto;display:block;margin:0 auto;border-radius:12px;box-shadow:0 4px 24px rgba(30,48,91,0.08);" /></div></body></html>`
     }
    }
   }catch(err){
    console.warn('[email-trigger] renderJPEG fallback to HTML:',err)
    // Headless rendering is unavailable, so the raw HTML goes out as-is. Inline <svg> has
    // no reliable support across email clients (notably Outlook's Word engine), so rasterize
    // the donut chart to a CID-attached PNG instead of shipping markup that silently disappears.
    if(donutSvg){
     try{
      const sharp=(await import('sharp')).default
      const png=await sharp(Buffer.from(donutSvg)).resize(380,380).png().toBuffer()
      html=html.replace(donutSvg,'<img src="cid:sales-donut-chart" width="190" height="190" alt="Sales contribution donut chart" style="display:block;margin:0 auto;border:0;width:190px;height:190px" />')
      attachments=[...(attachments||[]),{filename:'sales-donut-chart.png',content:png,cid:'sales-donut-chart'}]
     }catch(pngErr){console.warn('[email-trigger] donut PNG fallback failed:',pngErr)}
    }
   }
  }
 }else html='<div style="white-space:pre-wrap;font:14px/1.8 Arial">'+esc(t.bodyType==='Static'?t.body:replace(t.body))+'</div>'
 return {subject:replace(t.subject),html,hasData,afterAccepted,...(messages?{messages}:{}),...(attachments?{attachments}:{})}
}
export type DispatchDeps={build:typeof buildEmail;send:(t:Trigger,email:{subject:string;html:string;attachments?:any[]})=>Promise<{accepted:number;rejected:number}>}
const deps:DispatchDeps={build:buildEmail,send:async(t,email)=>{
 const c=marketingMailConfig();if(!c.configured)throw Error('SMTP unavailable')
 const transport=nodemailer.createTransport({host:c.host,port:c.port,secure:c.port===465,auth:{user:c.user!,pass:c.pass!},connectionTimeout:15000,socketTimeout:30000,disableFileAccess:true,disableUrlAccess:true})
 try{const result=await transport.sendMail({from:c.user,to:t.to,cc:t.cc||undefined,bcc:t.bcc||undefined,replyTo:t.replyTo||undefined,...email,text:email.subject+'\nPlease view the formatted HTML email.',disableFileAccess:true,disableUrlAccess:true});return {accepted:result.accepted?.length||0,rejected:result.rejected?.length||0}}finally{transport.close()}
}}
/** Reserve before send, never retry an uncertain SMTP result automatically. */
export async function dispatchDue(now=Date.now(),io=deps){
 const claims=await transaction(s=>{
  s.heartbeat=new Date(now).toISOString()
  for(const run of s.runs.filter(r=>['Preparing','Sending'].includes(r.status)&&now-Date.parse(r.startedAt)>10*60000)){
   run.status='Unknown';run.detail='Worker interrupted. Verify mailbox before resuming.';run.finishedAt=new Date(now).toISOString();const t=s.triggers.find(t=>t.id===run.triggerId);if(t){t.status='Paused';t.lastResult='Unknown';t.nextRun=null}
  }
  return s.triggers.filter(t=>t.status==='Active'&&t.nextRun&&Date.parse(t.nextRun)<=now).slice(0,5).flatMap(t=>{
   const due=t.nextRun!,id=t.id+':'+due
   if(s.runs.some(r=>r.id===id)){t.nextRun=nextRun(t,now);return []}
   const run:Run={id,triggerId:t.id,name:t.name,scheduledAt:due,startedAt:new Date(now).toISOString(),status:'Preparing',detail:'Preparing fresh report',recipientCount:[t.to,t.cc,t.bcc].flatMap(s=>s.split(',').filter(x=>x.trim())).length}
   s.runs.push(run);t.nextRun=nextRun(t,now);if(now-Date.parse(due)>15*60000){run.status='Skipped';run.finishedAt=new Date(now).toISOString();run.detail='Missed scheduled run (more than 15 minutes late)';t.lastResult='Skipped';return []}return [{trigger:{...t},run}]
  })
 })
 for(const {trigger:t,run} of claims){
  let status:Run['status']='Failed',detail='Report generation failed. No email sent.',sending=false
  try{
   const email=await io.build(t,Date.parse(run.scheduledAt))
   if(!email.hasData&&t.condition==='Only when data is available'){status='Skipped';detail='No data for the selected report'}
   else{
    const allowed=await transaction(s=>{const current=s.triggers.find(x=>x.id===t.id),r=s.runs.find(x=>x.id===run.id)!;if(!current||current.status!=='Active'||current.revision!==t.revision){r.status='Skipped';return false}r.status='Sending';r.detail='Handing message to provider';return true})
    if(!allowed){status='Skipped';detail='Configuration changed or paused before delivery'}
    else if(email.messages&&email.messages.length>0){
     sending=true
     let sentCount=0,rejectedCount=0,failedCount=0
     for(const item of email.messages){
      const {afterAccepted:itemAfter,...itemMsg}=item
      const res=await io.send(t,itemMsg)
      if(res.accepted>0&&!res.rejected){
       await itemAfter?.()
       sentCount++
      }else if(res.rejected){
       rejectedCount++
      }else{
       failedCount++
      }
     }
     if(rejectedCount>0||(failedCount>0&&sentCount>0)){
      status='Partial'
      detail=`Sent ${sentCount}/${email.messages.length} individual emails (${rejectedCount} rejected, ${failedCount} failed)`
     }else if(sentCount>0){
      status='Accepted'
      detail=`Accepted by email provider · ${sentCount} individual email${sentCount===1?'':'s'} sent`
     }else{
      status='Failed'
      detail='Provider accepted no recipients'
     }
    }
    else{sending=true;const {afterAccepted,messages:_unused,...message}=email;const result=await io.send(t,message);if(result.accepted>0&&!result.rejected)await afterAccepted?.();status=result.rejected?'Partial':result.accepted?'Accepted':'Failed';detail=result.rejected?'Some recipients rejected; inspect mailbox before retrying':result.accepted?'Accepted by email provider (not delivery confirmation)':'Provider accepted no recipients'}
   }
  }catch(err:any){if(sending){status='Unknown';detail='Delivery outcome uncertain. Verify mailbox before resuming.'}else{console.error('[email-trigger dispatch error]', err);detail=err?.message?`Report generation failed: ${err.message}. No email sent.`:'Report generation failed. No email sent.'}}
  await transaction(s=>{const r=s.runs.find(x=>x.id===run.id)!;Object.assign(r,{status,detail,finishedAt:new Date().toISOString()});const current=s.triggers.find(x=>x.id===t.id);if(current){current.lastResult=status;if(['Unknown','Partial'].includes(status)){current.status='Paused';current.nextRun=null}}})
 }
 return {processed:claims.length,workerId:randomUUID()}
}

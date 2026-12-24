function reportWindow(date:string) {
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Invalid date')
 const start=new Date(date+'T00:00:00Z')
 if(!Number.isFinite(start.getTime()) || start.toISOString().slice(0,10)!==date) throw new Error('Invalid date')
 return [date,new Date(start.getTime()+86400000).toISOString().slice(0,10)]
}
export function leakageParams(from: string, to: string, company: string, review: string) {
  reportWindow(from)
  const end = reportWindow(to)[1]
  if (from > to || (Date.parse(end)-Date.parse(from))/86400000 > 93) throw new Error('Choose a date range of up to 93 days')
  if (!['ALL','KTAHV','KAPPL','VILLARAAG'].includes(company) || !['ALL','AI','Manual'].includes(review)) throw new Error('Invalid filter')
  return [from,end,company,company,review,review]
}
// Classification mirrors the existing enquiry-reverification workflow.
// AI recommendation and completed senior decision are independent signals.
export const leakageBase = `WITH reviews AS (
 SELECT company_belongs_to company, data_source source, cold_by_employee_name owner,
 generate_date_time review_date, call_count_before_cold attempts, 'Current' origin, uid, lead_id,
 LOWER(TRIM(COALESCE(AI_Verification_Category,''))) ai,
 LOWER(TRIM(COALESCE(verify_action_status_senior_verifier,''))) senior,
 (COALESCE(TRIM(verify_action_status_executive_verifier),'') <> '' AND COALESCE(TRIM(verify_action_status_senior_verifier),'') <> '') completed
 FROM fms_enquiry_cold_reverification_v2
 UNION ALL
 SELECT company, data_source, assign_to_mr, generate_datetime, call_count_before_cold, 'Archive', uid, lead_id,
 '', LOWER(TRIM(COALESCE(verify_action_status_senior_verifier,''))), 1
 FROM archieve_fms_enquiry_cold_reverification_v2
), classified AS (
 SELECT *, CASE
 WHEN ai LIKE '%escalate%' OR ai LIKE '%abhilash%' THEN 'Escalation'
 WHEN ai LIKE '%other%' THEN 'Reassign'
 WHEN ai LIKE '%reopen%' THEN 'Reopen'
 WHEN ai LIKE '%cold%' THEN 'Cold'
 ELSE 'Manual review' END ai_bucket
 FROM reviews
), signals AS (
 SELECT *, (ai_bucket = 'Reopen') ai_reopened,
 (completed = 1 AND senior = 'reopen') manual_reopened,
 CASE WHEN origin = 'Current' AND ai_bucket <> 'Manual review' THEN 'AI' ELSE 'Manual' END review
 FROM classified
), filtered AS (
 SELECT * FROM signals WHERE review_date >= ? AND review_date < ? AND (? = 'ALL' OR company = ?) AND (? = 'ALL' OR review = ?)
)`
export const leakageQuery = `${leakageBase}
SELECT COALESCE(NULLIF(TRIM(company),''),'Unattributed') company,
 COALESCE(NULLIF(TRIM(source),''),'Unattributed') source,
 COALESCE(NULLIF(TRIM(owner),''),'Unassigned') owner, review, origin,
 COUNT(*) cold, SUM(ai_reopened OR manual_reopened) reopened,
 SUM(ai_reopened) aiReopened, SUM(manual_reopened) manualReopened,
 SUM(ai_reopened AND manual_reopened) bothReopened,
 SUM(ai_bucket = 'Reassign') aiReassign,
 SUM(ai_bucket = 'Escalation') aiEscalated,
 SUM(completed = 1 AND senior = 'reopen to other') manualReassign,
 SUM(completed = 1 AND senior = 'reopen and escalate to abhilash sir') manualEscalated,
 SUM(completed = 0) pending,
 SUM(ai_reopened AND completed = 1 AND senior = 'cold') aiRejected,
 SUM(attempts IS NULL OR attempts < 0) missingAttempts,
 SUM(COALESCE(TRIM(company),'') = '') missingCompany,
 SUM(COALESCE(TRIM(source),'') = '') missingSource,
 SUM(COALESCE(TRIM(owner),'') = '') missingOwner,
 SUM(CASE WHEN (ai_reopened OR manual_reopened) AND attempts IS NOT NULL
 AND TRIM(CAST(attempts AS CHAR)) REGEXP '^[0-9]+$' AND CAST(attempts AS UNSIGNED) < 3 THEN 1 ELSE 0 END) lowAttempts
FROM filtered
GROUP BY company, source, owner, review, origin ORDER BY reopened DESC, cold DESC`
export interface LeakageRow {company:string;source:string;owner:string;review:string;origin:string;cold:number;reopened:number;lowAttempts:number;aiReopened:number;manualReopened:number;bothReopened:number;aiReassign:number;aiEscalated:number;manualReassign:number;manualEscalated:number;pending:number;aiRejected:number;missingAttempts:number;missingCompany:number;missingSource:number;missingOwner:number}

export const leakageDiagnosticsQuery = `${leakageBase}
SELECT COUNT(*) records,
 COUNT(DISTINCT NULLIF(TRIM(uid),'')) distinctReviewIds,
 COUNT(DISTINCT NULLIF(TRIM(lead_id),'')) distinctLeadIds,
 SUM(COALESCE(TRIM(uid),'') = '') missingReviewIds,
 SUM(COALESCE(TRIM(lead_id),'') = '') missingLeadIds,
 MIN(review_date) firstReview, MAX(review_date) lastReview
FROM filtered`

export interface LeakageReasonRow {
  reason: string
  total: number
  reviewed: number
  pending: number
  manualReopened: number
  aiReopened: number
  reopened: number
}

export const leakageReasonsQuery = `WITH reviews AS (
 SELECT company_belongs_to company, generate_date_time review_date, 'Current' origin,
 LOWER(TRIM(COALESCE(AI_Verification_Category,''))) ai,
 LOWER(TRIM(COALESCE(verify_action_status_senior_verifier,''))) senior,
 (COALESCE(TRIM(verify_action_status_executive_verifier),'') <> '' AND COALESCE(TRIM(verify_action_status_senior_verifier),'') <> '') completed,
 COALESCE(NULLIF(TRIM(valid_reason_senior_verifier),''), NULLIF(TRIM(valid_reason_executive_verifier),''), 'Unspecified') reason
 FROM fms_enquiry_cold_reverification_v2
 UNION ALL
 SELECT company, generate_datetime, 'Archive',
 '', LOWER(TRIM(COALESCE(verify_action_status_senior_verifier,''))), 1,
 COALESCE(NULLIF(TRIM(valid_reason_senior_verifier),''), NULLIF(TRIM(valid_reason_executive_verifier),''), 'Unspecified') reason
 FROM archieve_fms_enquiry_cold_reverification_v2
), classified AS (
 SELECT *, CASE
 WHEN ai LIKE '%escalate%' OR ai LIKE '%abhilash%' THEN 'Escalation'
 WHEN ai LIKE '%other%' THEN 'Reassign'
 WHEN ai LIKE '%reopen%' THEN 'Reopen'
 WHEN ai LIKE '%cold%' THEN 'Cold'
 ELSE 'Manual review' END ai_bucket
 FROM reviews
), signals AS (
 SELECT *, (ai_bucket = 'Reopen') ai_reopened,
 (completed = 1 AND senior = 'reopen') manual_reopened,
 CASE WHEN origin = 'Current' AND ai_bucket <> 'Manual review' THEN 'AI' ELSE 'Manual' END review
 FROM classified
), filtered AS (
 SELECT * FROM signals WHERE review_date >= ? AND review_date < ? AND (? = 'ALL' OR company = ?) AND (? = 'ALL' OR review = ?)
)
SELECT reason,
 COUNT(*) total,
 SUM(completed = 1) reviewed,
 SUM(completed = 0) pending,
 SUM(manual_reopened) manualReopened,
 SUM(ai_reopened) aiReopened,
 SUM(ai_reopened OR manual_reopened) reopened
FROM filtered
GROUP BY reason
ORDER BY total DESC, manualReopened DESC`

export interface LeakagePendingDoerRow {
  doer: string
  stage: 'Executive' | 'Senior'
  pending: number
}

export const leakagePendingDoersQuery = `WITH reviews AS (
 SELECT company_belongs_to company, generate_date_time review_date, 'Current' origin,
 LOWER(TRIM(COALESCE(AI_Verification_Category,''))) ai,
 COALESCE(TRIM(verify_action_status_executive_verifier),'') exec_status,
 COALESCE(TRIM(verify_action_status_senior_verifier),'') senior_status,
 COALESCE(NULLIF(TRIM(doer_executive_verifier),''), NULLIF(TRIM(doer_executive_verifier_email_id),''), 'Unassigned') exec_doer,
 COALESCE(NULLIF(TRIM(doer_senior_verifier),''), NULLIF(TRIM(doer_senior_verifier_email_id),''), 'Unassigned') senior_doer
 FROM fms_enquiry_cold_reverification_v2
), classified AS (
 SELECT *, CASE
 WHEN ai LIKE '%escalate%' OR ai LIKE '%abhilash%' THEN 'Escalation'
 WHEN ai LIKE '%other%' THEN 'Reassign'
 WHEN ai LIKE '%reopen%' THEN 'Reopen'
 WHEN ai LIKE '%cold%' THEN 'Cold'
 ELSE 'Manual review' END ai_bucket
 FROM reviews
), signals AS (
 SELECT *,
 CASE WHEN origin = 'Current' AND ai_bucket <> 'Manual review' THEN 'AI' ELSE 'Manual' END review,
 (exec_status <> '' AND senior_status <> '') completed
 FROM classified
), filtered AS (
 SELECT * FROM signals
 WHERE completed = 0
   AND review_date >= ? AND review_date < ?
   AND (? = 'ALL' OR company = ?)
   AND (? = 'ALL' OR review = ?)
)
SELECT
 CASE WHEN exec_status = '' THEN exec_doer ELSE senior_doer END AS doer,
 CASE WHEN exec_status = '' THEN 'Executive' ELSE 'Senior' END AS stage,
 COUNT(*) AS pending
FROM filtered
GROUP BY 1, 2
ORDER BY pending DESC, doer ASC`

export interface LeakageConversionRow {
  company: string
  owner: string
  convertedLeads: number
  convertedOrders: number
  totalAmount: number
}

export const leakageConversionsQuery = `WITH reviews AS (
 SELECT company_belongs_to company, cold_by_employee_name owner,
 generate_date_time review_date, 'Current' origin,
 RIGHT(REGEXP_REPLACE(COALESCE(mobile,''), '[^0-9]', ''), 10) norm_phone,
 LOWER(TRIM(COALESCE(email_id,''))) norm_email,
 LOWER(TRIM(COALESCE(AI_Verification_Category,''))) ai,
 LOWER(TRIM(COALESCE(verify_action_status_senior_verifier,''))) senior,
 (COALESCE(TRIM(verify_action_status_executive_verifier),'') <> '' AND COALESCE(TRIM(verify_action_status_senior_verifier),'') <> '') completed
 FROM fms_enquiry_cold_reverification_v2
 UNION ALL
 SELECT company, assign_to_mr, generate_datetime, 'Archive',
 RIGHT(REGEXP_REPLACE(COALESCE(mobile,''), '[^0-9]', ''), 10),
 LOWER(TRIM(COALESCE(email_id,''))),
 '', LOWER(TRIM(COALESCE(verify_action_status_senior_verifier,''))), 1
 FROM archieve_fms_enquiry_cold_reverification_v2
), classified AS (
 SELECT *, CASE
 WHEN ai LIKE '%escalate%' OR ai LIKE '%abhilash%' THEN 'Escalation'
 WHEN ai LIKE '%other%' THEN 'Reassign'
 WHEN ai LIKE '%reopen%' THEN 'Reopen'
 WHEN ai LIKE '%cold%' THEN 'Cold'
 ELSE 'Manual review' END ai_bucket
 FROM reviews
), signals AS (
 SELECT *,
 (ai_bucket = 'Reopen') ai_reopened,
 (completed = 1 AND senior IN ('reopen', 'reopen to other', 'reopen and escalate to abhilash sir')) any_manual_reopen,
 CASE WHEN origin = 'Current' AND ai_bucket <> 'Manual review' THEN 'AI' ELSE 'Manual' END review
 FROM classified
), filtered AS (
 SELECT * FROM signals
 WHERE (ai_reopened OR any_manual_reopen)
   AND review_date >= ? AND review_date < ?
   AND (? = 'ALL' OR company = ?)
   AND (? = 'ALL' OR review = ?)
), reopened_leads AS (
 SELECT
  COALESCE(NULLIF(TRIM(company),''),'Unattributed') company,
  COALESCE(NULLIF(TRIM(owner),''),'Unassigned') owner,
  MIN(review_date) first_reopen_date,
  NULLIF(CASE WHEN LENGTH(norm_phone) = 10 AND norm_phone NOT REGEXP '^([0-9])\\\\1{9}$' AND norm_phone <> '1234567890' THEN norm_phone ELSE '' END, '') COLLATE utf8mb4_general_ci phone10,
  NULLIF(CASE WHEN norm_email LIKE '%@%.%' AND norm_email NOT LIKE '%kairali%' AND norm_email NOT LIKE '%ayurvedichealingvillage%' AND norm_email NOT LIKE '%villaraag%' AND norm_email NOT LIKE 'noemail%' AND norm_email NOT LIKE 'test@%' AND norm_email NOT LIKE 'na@%' THEN norm_email ELSE '' END, '') COLLATE utf8mb4_general_ci email_clean
 FROM filtered
 GROUP BY 1, 2, 4, 5
), convs AS (
 SELECT id, booking_order_id, date_and_time,
  RIGHT(REGEXP_REPLACE(COALESCE(mobile,''), '[^0-9]', ''), 10) COLLATE utf8mb4_general_ci c_phone10,
  LOWER(TRIM(COALESCE(email,''))) COLLATE utf8mb4_general_ci c_email,
  CASE
   WHEN CAST(NULLIF(REGEXP_REPLACE(COALESCE(amount_after_return,'0'), '[^0-9.-]', ''), '') AS DECIMAL(15,2)) > 0
    THEN CAST(NULLIF(REGEXP_REPLACE(COALESCE(amount_after_return,'0'), '[^0-9.-]', ''), '') AS DECIMAL(15,2))
   ELSE COALESCE(CAST(NULLIF(REGEXP_REPLACE(COALESCE(conversion_amount,'0'), '[^0-9.-]', ''), '') AS DECIMAL(15,2)), 0)
  END amt
 FROM conversion_updates_employeewise
 WHERE date_and_time >= ?
   AND LOWER(COALESCE(booking_status,'')) NOT IN ('booking cancelled','cancelled','no show','voucher','complimentary')
   AND LOWER(COALESCE(booking_type,'')) <> 'sample order'
), dedup_conv AS (
 SELECT
  c.id conv_id,
  COALESCE(NULLIF(TRIM(c.booking_order_id),''), CAST(c.id AS CHAR)) order_key,
  c.amt,
  MIN(r.company) company,
  MIN(r.owner) owner,
  MIN(CONCAT_WS('|', COALESCE(r.phone10,''), COALESCE(r.email_clean,''))) lead_key
 FROM reopened_leads r
 JOIN convs c ON c.date_and_time >= r.first_reopen_date AND (
   (r.phone10 IS NOT NULL AND c.c_phone10 = r.phone10)
   OR (r.email_clean IS NOT NULL AND c.c_email = r.email_clean)
 )
 GROUP BY c.id, order_key, c.amt
)
SELECT
 company,
 owner,
 COUNT(DISTINCT lead_key) AS convertedLeads,
 COUNT(DISTINCT order_key) AS convertedOrders,
 ROUND(COALESCE(SUM(amt), 0), 2) AS totalAmount
FROM dedup_conv
GROUP BY company, owner
ORDER BY totalAmount DESC, convertedLeads DESC`

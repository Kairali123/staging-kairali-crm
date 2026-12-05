import { getPool } from '@/lib/db'
import { parsePermissionsFromDbRow } from '@/lib/db-auth'

export const PERMISSION_MODULE_COLUMNS = [
  'bookings',
  'calls',
  'consultations',
  'dashboard',
  'employee',
  'escalations',
  'fms',
  'guests',
  'helpdesk',
  'invoices',
  'leads',
  'marketing',
  'payments',
  'performance',
  'prescriptions',
  'reports',
  'team',
  'users',
  'villa_raag',
  'calls_report',
  'sales_report',
  'marketing_facebook_report',
  'marketing_google_report',
  'google_adword_report',
  'marketing_funnel',
  'portal_hub',
  'sales_target_portal',
  'call_recording_portal',
  'doctor_portal',
  'partner_onboard_form',
  'partners',
  'ai_voice_menu',
  'ai_voice_sent',
  'ai_voice_received',
  'ai_voice_summary',
  'new_order_fms',
  'primary_order_form',
  'riya_sharma',
  'meetings',
  'accounts_tracker',
  'crr_fms',
  'cold_enquiry_reverification',
  'dialshree_menu_view',
  'dialshree_received_view',
  'dialshree_sent_view',
  'sales_call_audit',
  'deal_assistant',
  'mr-fms',
  'dialshree_menu',
  'sales_calling',
  'ktahv_pi_audit_tracker',
  'ktahv_opration_report',
  'good_lead_leakage',
  'marketing_daily_report',
  'daily_sales_alert',
  'dialshree_lead_lost',
  'lead_lost_monitor',
] as const

/**
 * Maps a list of granular permission keys (e.g. ['dashboard.view', 'crr_fms.view'])
 * into individual column values for `user_role_permissions`.
 */
export function mapPermissionsToColumns(permissions: string[]): Record<string, string> {
  const isSuper = permissions.includes('all')
  const record: Record<string, string> = {}

  for (const col of PERMISSION_MODULE_COLUMNS) {
    if (isSuper) {
      if (
        [
          'reports',
          'calls_report',
          'sales_report',
          'marketing_facebook_report',
          'marketing_google_report',
          'google_adword_report',
        ].includes(col)
      ) {
        record[col] = JSON.stringify({ view: true, export: true })
      } else {
        record[col] = 'ALL'
      }
      continue
    }

    // Match permissions for this column
    const normalizedCol = col.replace(/_/g, '-').toLowerCase()
    const matchingPerms = permissions.filter((p) => {
      const pNorm = p.replace(/_/g, '-').toLowerCase()
      if (pNorm === normalizedCol || pNorm.startsWith(`${normalizedCol}.`)) return true
      if (col === 'dialshree_menu_view' && (pNorm.startsWith('dialshree-menu.view') || pNorm.startsWith('dialshree-menu.'))) return true
      if (col === 'dialshree_received_view' && (pNorm.startsWith('dialshree-received.view') || pNorm.startsWith('dialshree-received.'))) return true
      if (col === 'dialshree_sent_view' && (pNorm.startsWith('dialshree-sent.view') || pNorm.startsWith('dialshree-sent.'))) return true
      if (col === 'dialshree_menu' && pNorm.startsWith('dialshree-menu')) return true
      return false
    })

    if (matchingPerms.length === 0) {
      record[col] = ''
      continue
    }

    if (
      [
        'reports',
        'calls_report',
        'sales_report',
        'marketing_facebook_report',
        'marketing_google_report',
        'google_adword_report',
      ].includes(col)
    ) {
      record[col] = JSON.stringify({ view: true, export: true })
      continue
    }

    const explicitActions = matchingPerms
      .filter((p) => p.includes('.'))
      .map((p) => p.substring(p.lastIndexOf('.') + 1).trim())
      .filter(Boolean)

    if (explicitActions.length > 0) {
      record[col] = Array.from(new Set(explicitActions)).join(', ')
    } else if (matchingPerms.length > 0) {
      record[col] = 'view'
    } else {
      record[col] = ''
    }
  }

  return record
}

/**
 * Saves permissions to `user_role_permissions` (upsert by email).
 */
export async function syncUserRolePermissions(
  email: string,
  role: string,
  permissions: string[]
): Promise<void> {
  if (!email || !email.trim()) return

  const cleanEmail = email.trim().toLowerCase()
  const pool = await getPool()
  const columnValues = mapPermissionsToColumns(permissions)

  let allowedCols = new Set(Object.keys(columnValues))
  try {
    const [existingCols]: any = await pool.query('SHOW COLUMNS FROM user_role_permissions')
    if (Array.isArray(existingCols) && existingCols.length > 0) {
      const dbColSet = new Set(existingCols.map((c: any) => String(c.Field).toLowerCase()))
      allowedCols = new Set(Object.keys(columnValues).filter((col) => dbColSet.has(col.toLowerCase())))
    }
  } catch {
    // If SHOW COLUMNS fails, proceed with all mapped columns
  }

  const activeColEntries = Object.entries(columnValues).filter(([col]) => allowedCols.has(col))
  const columns = ['email', 'role', ...activeColEntries.map(([col]) => col)]
  const values = [cleanEmail, role, ...activeColEntries.map(([, val]) => val)]

  const placeholders = columns.map(() => '?').join(', ')
  const updateClause = columns
    .filter((c) => c !== 'email')
    .map((c) => `\`${c}\` = VALUES(\`${c}\`)`)
    .join(', ')

  const sql = `
    INSERT INTO user_role_permissions (${columns.map((c) => `\`${c}\``).join(', ')})
    VALUES (${placeholders})
    ON DUPLICATE KEY UPDATE ${updateClause}, updated_at = CURRENT_TIMESTAMP
  `

  await pool.query(sql, values)
}

/**
 * Finds user in `userlogin` by ID, unique_key, user_id, or email_id.
 */
export async function findUserloginRecord(idOrKey: string) {
  const pool = await getPool()
  const [rows]: any = await pool.query(
    `SELECT * FROM userlogin WHERE id = ? OR unique_key = ? OR user_id = ? OR LOWER(TRIM(email_id)) = ? LIMIT 1`,
    [idOrKey, idOrKey, idOrKey, idOrKey.toLowerCase().trim()]
  )
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null
}

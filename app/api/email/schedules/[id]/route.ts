import { NextRequest, NextResponse } from 'next/server';
import { getPool } from '@/lib/db';
import { authorizeApiRequest, unauthorizedResponse } from '@/lib/api-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const isAuthorized = await authorizeApiRequest(req);
  if (!isAuthorized) return unauthorizedResponse(req);

  try {
    const { id } = await context.params;
    const body = await req.json();
    const pool = await getPool();

    const updates: string[] = [];
    const values: any[] = [];

    if (typeof body.status === 'string' && body.status.trim()) {
      updates.push('status = ?');
      values.push(body.status.trim().slice(0, 32));
    }
    if (typeof body.subject === 'string' && body.subject.trim()) {
      updates.push('subject = ?');
      values.push(body.subject.trim().slice(0, 255));
    }
    if (typeof body.htmlContent === 'string' && body.htmlContent.trim()) {
      updates.push('html_content = ?');
      values.push(body.htmlContent);
    }
    if (typeof body.templateName === 'string' && body.templateName.trim()) {
      updates.push('template_name = ?');
      values.push(body.templateName.trim().slice(0, 140));
    }
    if (typeof body.templateId === 'string') {
      updates.push('template_id = ?');
      values.push(body.templateId.trim().slice(0, 120) || null);
    }

    if (updates.length === 0) {
      return NextResponse.json({ success: false, error: 'No fields to update' }, { status: 400 });
    }

    values.push(id);
    const [result] = await pool.query<any>(
      `UPDATE email_marketing_schedules SET ${updates.join(', ')} WHERE id = ?`,
      values
    );

    if (!result?.affectedRows) {
      return NextResponse.json({ success: false, error: 'Schedule not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[api/email/schedules PATCH] Error:', err);
    return NextResponse.json({ success: false, error: err?.message || 'Failed to update schedule' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const isAuthorized = await authorizeApiRequest(req);
  if (!isAuthorized) return unauthorizedResponse(req);

  try {
    const { id } = await context.params;
    const pool = await getPool();
    const [result] = await pool.query<any>(`DELETE FROM email_marketing_schedules WHERE id = ?`, [id]);
    if (!result?.affectedRows) {
      return NextResponse.json({ success: false, error: 'Schedule not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[api/email/schedules DELETE] Error:', err);
    return NextResponse.json({ success: false, error: err?.message || 'Failed to delete schedule' }, { status: 500 });
  }
}

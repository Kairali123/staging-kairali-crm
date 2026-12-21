import { NextRequest, NextResponse } from 'next/server';
import { getPool } from '@/lib/db';
import { authorizeApiRequest, unauthorizedResponse } from '@/lib/api-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const isAuthorized = await authorizeApiRequest(req);
  if (!isAuthorized) return unauthorizedResponse(req);

  try {
    const { id } = await context.params;
    if (!id) {
      return NextResponse.json({ success: false, error: 'Campaign ID is required' }, { status: 400 });
    }

    const pool = await getPool();
    const [result] = await pool.query<any>('DELETE FROM email_marketing_campaigns WHERE id = ?', [id]);
    if (!result?.affectedRows) {
      return NextResponse.json({ success: false, error: 'Campaign not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('[api/email/campaigns DELETE] Error:', error);
    return NextResponse.json({ success: false, error: error?.message || 'Failed to delete campaign' }, { status: 500 });
  }
}

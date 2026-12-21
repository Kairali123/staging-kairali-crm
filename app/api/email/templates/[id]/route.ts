import { NextRequest, NextResponse } from 'next/server';
import { getPool } from '@/lib/db';
import { authorizeApiRequest, unauthorizedResponse } from '@/lib/api-auth';

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const isAuthorized = await authorizeApiRequest(req);
  if (!isAuthorized) return unauthorizedResponse(req);

  try {
    const { id } = await context.params;
    if (!id || id.startsWith('builtin-')) {
      return NextResponse.json(
        { success: false, error: 'Built-in templates cannot be deleted.' },
        { status: 400 }
      );
    }

    const pool = await getPool();
    await pool.query('DELETE FROM email_template_versions WHERE template_id = ?', [id]);
    const [result] = await pool.query<any>('DELETE FROM email_templates WHERE id = ?', [id]);

    if (!result?.affectedRows) {
      return NextResponse.json(
        { success: false, error: 'Template not found.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('[email/templates DELETE] Error:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to delete template' },
      { status: 500 }
    );
  }
}

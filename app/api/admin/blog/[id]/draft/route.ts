import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApiAccess } from '@/lib/admin-auth';
import { BlogNotFoundError, discardBlogWorkingDraft } from '@/lib/db/blog';

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await requireAdminApiAccess(request, 'blog');
  if (!access.ok) return access.response;

  const { id } = await params;
  if (!id?.trim()) {
    return NextResponse.json(
      { success: false, error: 'ID članka je obavezan.' },
      { status: 400 },
    );
  }

  try {
    const post = await discardBlogWorkingDraft(id.trim());
    return NextResponse.json({ success: true, post });
  } catch (err) {
    if (err instanceof BlogNotFoundError) {
      return NextResponse.json(
        { success: false, error: 'Članak nije pronađen.' },
        { status: 404 },
      );
    }
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Greška pri odbacivanju radne verzije: ${msg}` },
      { status: 500 },
    );
  }
}

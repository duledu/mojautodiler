import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApiAccess } from '@/lib/admin-auth';
import { listBlogPostRevisions } from '@/lib/db/blog';

export async function GET(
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
    const revisions = await listBlogPostRevisions(id.trim());
    return NextResponse.json({ success: true, revisions });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Greška pri učitavanju revizija: ${msg}` },
      { status: 500 },
    );
  }
}

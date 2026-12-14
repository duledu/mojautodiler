import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { requireAdminApiAccess } from '@/lib/admin-auth';
import { BlogNotFoundError, restoreBlogPostRevision } from '@/lib/db/blog';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; revisionId: string }> },
) {
  const access = await requireAdminApiAccess(request, 'blog');
  if (!access.ok) return access.response;
  const { session } = access;

  const { id, revisionId } = await params;
  if (!id?.trim() || !revisionId?.trim()) {
    return NextResponse.json(
      { success: false, error: 'ID članka i ID revizije su obavezni.' },
      { status: 400 },
    );
  }

  let mode: 'working_draft' | 'live' = 'working_draft';
  try {
    const body = (await request.json().catch(() => ({}))) as { mode?: unknown };
    if (body.mode === 'live') mode = 'live';
  } catch {
    // default mode
  }

  try {
    const post = await restoreBlogPostRevision(id.trim(), revisionId.trim(), {
      mode,
      actor: { email: session.email, name: session.name },
    });
    if (!post.hasWorkingDraft) {
      try {
        revalidatePath('/sitemap.xml');
        revalidatePath('/sr/blog');
        revalidatePath(`/sr/blog/${post.slug}`);
      } catch { /* unit test context */ }
    }
    return NextResponse.json({ success: true, post });
  } catch (err) {
    if (err instanceof BlogNotFoundError) {
      return NextResponse.json(
        { success: false, error: err.message },
        { status: 404 },
      );
    }
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Greška pri vraćanju revizije: ${msg}` },
      { status: 500 },
    );
  }
}

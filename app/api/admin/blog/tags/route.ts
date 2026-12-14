import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApiAccess } from '@/lib/admin-auth';
import { deleteBlogTag, listBlogTags, renameBlogTag } from '@/lib/db/blog';
import { BlogContentValidationError } from '@/lib/blog-content';

export async function GET(request: NextRequest) {
  const access = await requireAdminApiAccess(request, 'blog');
  if (!access.ok) return access.response;

  try {
    const tags = await listBlogTags();
    return NextResponse.json({ success: true, tags });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Greška pri učitavanju tagova: ${msg}` },
      { status: 500 },
    );
  }
}

export async function PATCH(request: NextRequest) {
  const access = await requireAdminApiAccess(request, 'blog');
  if (!access.ok) return access.response;

  let body: { oldTag?: unknown; newTag?: unknown };
  try {
    body = (await request.json()) as { oldTag?: unknown; newTag?: unknown };
  } catch {
    return NextResponse.json(
      { success: false, error: 'Nevalidan JSON format zahteva.' },
      { status: 400 },
    );
  }

  try {
    const result = await renameBlogTag(
      String(body.oldTag ?? ''),
      String(body.newTag ?? ''),
    );
    const tags = await listBlogTags();
    return NextResponse.json({ success: true, ...result, tags });
  } catch (err) {
    if (err instanceof BlogContentValidationError) {
      return NextResponse.json({ success: false, error: err.message }, { status: 422 });
    }
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Greška pri preimenovanju taga: ${msg}` },
      { status: 500 },
    );
  }
}

export async function DELETE(request: NextRequest) {
  const access = await requireAdminApiAccess(request, 'blog');
  if (!access.ok) return access.response;

  let body: { tag?: unknown };
  try {
    body = (await request.json()) as { tag?: unknown };
  } catch {
    return NextResponse.json(
      { success: false, error: 'Nevalidan JSON format zahteva.' },
      { status: 400 },
    );
  }

  try {
    const result = await deleteBlogTag(String(body.tag ?? ''));
    const tags = await listBlogTags();
    return NextResponse.json({ success: true, ...result, tags });
  } catch (err) {
    if (err instanceof BlogContentValidationError) {
      return NextResponse.json({ success: false, error: err.message }, { status: 422 });
    }
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Greška pri brisanju taga: ${msg}` },
      { status: 500 },
    );
  }
}

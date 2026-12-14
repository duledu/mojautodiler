import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { requireAdminApiAccess } from '@/lib/admin-auth';
import {
  BlogNotFoundError,
  BlogSlugConflictError,
  deleteBlogCategory,
  updateBlogCategory,
} from '@/lib/db/blog';
import { BlogContentValidationError } from '@/lib/blog-content';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await requireAdminApiAccess(request, 'blog');
  if (!access.ok) return access.response;

  const { id } = await params;
  if (!id?.trim()) {
    return NextResponse.json(
      { success: false, error: 'ID kategorije je obavezan.' },
      { status: 400 },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { success: false, error: 'Nevalidan JSON format zahteva.' },
      { status: 400 },
    );
  }

  try {
    const category = await updateBlogCategory(id.trim(), {
      ...(body.name !== undefined ? { name: String(body.name) } : {}),
      ...(body.slug !== undefined ? { slug: String(body.slug) } : {}),
      ...(body.description !== undefined
        ? { description: typeof body.description === 'string' ? body.description : null }
        : {}),
    });
    try {
      revalidatePath('/sr/blog');
    } catch { /* unit test context */ }
    return NextResponse.json({ success: true, category });
  } catch (err) {
    if (err instanceof BlogNotFoundError) {
      return NextResponse.json({ success: false, error: err.message }, { status: 404 });
    }
    if (err instanceof BlogSlugConflictError) {
      return NextResponse.json(
        { success: false, error: `Slug "${err.slug}" je već zauzet.` },
        { status: 409 },
      );
    }
    if (err instanceof BlogContentValidationError) {
      return NextResponse.json({ success: false, error: err.message }, { status: 422 });
    }
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Greška pri izmeni kategorije: ${msg}` },
      { status: 500 },
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await requireAdminApiAccess(request, 'blog');
  if (!access.ok) return access.response;

  const { id } = await params;
  if (!id?.trim()) {
    return NextResponse.json(
      { success: false, error: 'ID kategorije je obavezan.' },
      { status: 400 },
    );
  }

  try {
    const result = await deleteBlogCategory(id.trim());
    try {
      revalidatePath('/sr/blog');
    } catch { /* unit test context */ }
    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    if (err instanceof BlogNotFoundError) {
      return NextResponse.json({ success: false, error: err.message }, { status: 404 });
    }
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Greška pri brisanju kategorije: ${msg}` },
      { status: 500 },
    );
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { requireAdminApiAccess } from '@/lib/admin-auth';
import { updateDealer, type DealerInput } from '@/lib/db/dealers';
import { slugify } from '@/lib/utils';
import type { Dealer } from '@/types/vehicle';

function clean(value: unknown): string | undefined {
  const text = typeof value === 'string' ? value.trim() : '';
  return text || undefined;
}

export async function handleAdminDealerPut(
  request: NextRequest,
  id: string,
  saveDealerUpdate: (dealerId: string, input: Partial<DealerInput>) => Promise<Dealer> = updateDealer,
) {
  const access = await requireAdminApiAccess(request, 'full');
  if (!access.ok) return access.response;

  const cleanId = id.trim();
  if (!cleanId) {
    return NextResponse.json({ success: false, error: 'Nedostaje ID partnera' }, { status: 400 });
  }

  try {
    const body = (await request.json()) as Record<string, unknown>;

    const hasName = body.name !== undefined;
    const hasPhone = body.phone !== undefined;
    const hasLocation = body.location !== undefined;

    const name = hasName ? clean(body.name) : undefined;
    const phone = hasPhone ? clean(body.phone) : undefined;
    const location = hasLocation ? clean(body.location) : undefined;

    if ((hasName && !name) || (hasPhone && !phone) || (hasLocation && !location)) {
      return NextResponse.json(
        { success: false, error: 'Naziv, telefon i lokacija su obavezni' },
        { status: 400 },
      );
    }

    const nextSlug =
      body.slug !== undefined
        ? (clean(body.slug) || (name ? slugify(name) : undefined))
        : undefined;

    if (body.slug !== undefined && !nextSlug) {
      return NextResponse.json({ success: false, error: 'Slug ne može biti prazan' }, { status: 400 });
    }

    const dealer = await saveDealerUpdate(cleanId, {
      ...(name !== undefined && { name }),
      ...(nextSlug !== undefined && { slug: nextSlug }),
      ...(body.logo !== undefined && { logo: clean(body.logo) ?? '' }),
      ...(phone !== undefined && { phone }),
      ...(body.viber !== undefined && { viber: clean(body.viber) ?? '' }),
      ...(body.instagram !== undefined && { instagram: clean(body.instagram) ?? '' }),
      ...(body.facebook !== undefined && { facebook: clean(body.facebook) ?? '' }),
      ...(location !== undefined && { location }),
      ...(body.address !== undefined && { address: clean(body.address) ?? '' }),
      ...(body.locationName !== undefined && { locationName: clean(body.locationName) ?? '' }),
      ...(body.googleMapsEmbedUrl !== undefined && { googleMapsEmbedUrl: clean(body.googleMapsEmbedUrl) ?? '' }),
      ...(body.googleMapsUrl !== undefined && { googleMapsUrl: clean(body.googleMapsUrl) ?? '' }),
      ...(body.description !== undefined && { description: clean(body.description) ?? '' }),
      ...(body.workingHours !== undefined && { workingHours: clean(body.workingHours) ?? '' }),
      ...(body.isVerified !== undefined && { isVerified: Boolean(body.isVerified) }),
      ...(body.status !== undefined && { status: body.status === 'hidden' ? 'hidden' : 'active' }),
    });

    try {
      revalidatePath('/sitemap.xml');
      revalidatePath('/sr');
      revalidatePath('/sr/inventory');
      revalidatePath('/[locale]/vehicle/[slug]', 'page');
      revalidatePath('/sr/admin/dealers');
    } catch { /* unit test context */ }

    return NextResponse.json({ success: true, dealer });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('Record to update not found')) {
      return NextResponse.json({ success: false, error: 'Partner nije pronađen' }, { status: 404 });
    }
    if (msg.includes('Unique constraint')) {
      return NextResponse.json({ success: false, error: 'Partner sa ovim slug-om već postoji' }, { status: 409 });
    }
    return NextResponse.json({ success: false, error: 'Greška pri čuvanju partnera' }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return handleAdminDealerPut(request, id);
}

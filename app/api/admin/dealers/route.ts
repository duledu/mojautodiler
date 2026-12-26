import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { requireAdminApiAccess } from '@/lib/admin-auth';
import { createDealer, getAllDealers, type DealerInput } from '@/lib/db/dealers';
import { slugify } from '@/lib/utils';
import type { Dealer } from '@/types/vehicle';

function clean(value: unknown): string | undefined {
  const text = typeof value === 'string' ? value.trim() : '';
  return text || undefined;
}

export async function handleAdminDealersGet(
  request: NextRequest,
  loadDealers: () => Promise<Dealer[]> = getAllDealers,
) {
  const access = await requireAdminApiAccess(request, 'full');
  if (!access.ok) return access.response;

  try {
    const dealers = await loadDealers();
    return NextResponse.json({ success: true, dealers });
  } catch {
    return NextResponse.json({ success: false, error: 'Greška pri učitavanju partnera' }, { status: 500 });
  }
}

export async function handleAdminDealersPost(
  request: NextRequest,
  saveDealer: (input: DealerInput) => Promise<Dealer> = createDealer,
) {
  const access = await requireAdminApiAccess(request, 'full');
  if (!access.ok) return access.response;

  try {
    const body = await request.json();
    const name = clean(body.name);
    const phone = clean(body.phone);
    const location = clean(body.location);

    if (!name || !phone || !location) {
      return NextResponse.json({ success: false, error: 'Naziv, telefon i lokacija su obavezni' }, { status: 400 });
    }

    const dealer = await saveDealer({
      name,
      phone,
      location,
      slug: clean(body.slug) || slugify(name),
      logo: clean(body.logo),
      viber: clean(body.viber),
      instagram: clean(body.instagram),
      facebook: clean(body.facebook),
      address: clean(body.address),
      locationName: clean(body.locationName),
      googleMapsEmbedUrl: clean(body.googleMapsEmbedUrl),
      googleMapsUrl: clean(body.googleMapsUrl),
      description: clean(body.description),
      workingHours: clean(body.workingHours),
      isVerified: body.isVerified !== false,
      status: body.status === 'hidden' ? 'hidden' : 'active',
    });

    try {
      revalidatePath('/sitemap.xml');
      revalidatePath('/sr');
      revalidatePath('/sr/inventory');
      revalidatePath('/[locale]/vehicle/[slug]', 'page');
      revalidatePath('/sr/admin/dealers');
    } catch { /* unit test context */ }

    return NextResponse.json({ success: true, dealer }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('Unique constraint')) {
      return NextResponse.json({ success: false, error: 'Partner sa ovim slug-om već postoji' }, { status: 409 });
    }
    return NextResponse.json({ success: false, error: 'Greška pri kreiranju partnera' }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  return handleAdminDealersGet(request);
}

export async function POST(request: NextRequest) {
  return handleAdminDealersPost(request);
}

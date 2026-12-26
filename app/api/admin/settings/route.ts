import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { requireAdminApiAccess } from '@/lib/admin-auth';
import { getDealerSettings, upsertDealerSettings } from '@/lib/db/settings';

export async function GET(request: NextRequest) {
  const access = await requireAdminApiAccess(request, 'full');
  if (!access.ok) return access.response;

  try {
    const settings = await getDealerSettings();
    return NextResponse.json({ success: true, settings });
  } catch {
    return NextResponse.json({ success: false, error: 'Greška pri učitavanju podešavanja' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const access = await requireAdminApiAccess(request, 'full');
  if (!access.ok) return access.response;

  try {
    const body = await request.json() as Record<string, string | undefined>;

    await upsertDealerSettings({
      businessName: body.name?.trim()         || undefined,
      phone:        body.phone?.trim()        || undefined,
      smsPhone:     body.smsPhone?.trim()     || undefined,
      email:        body.email?.trim()        || undefined,
      address:      body.address?.trim()      || undefined,
      workingHours: body.workingHours?.trim() || undefined,
      viber:        body.viber?.trim()        || undefined,
      facebookUrl:  body.facebook?.trim()     || undefined,
      instagramUrl: body.instagram?.trim()    || undefined,
      mapUrl:       body.mapUrl?.trim()       || undefined,
    });

    try {
      revalidatePath('/sr', 'layout');
      revalidatePath('/sr');
      revalidatePath('/sr/contact');
    } catch { /* unit test context */ }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false, error: 'Greška pri čuvanju podešavanja' }, { status: 500 });
  }
}

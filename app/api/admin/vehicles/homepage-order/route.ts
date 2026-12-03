import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { ADMIN_COOKIE, verifySessionToken } from '@/lib/admin-auth';
import {
  getAllVehicles,
  HomepageOrderConflictError,
  HomepageOrderValidationError,
  resetHomepageVehicleOrder,
  saveHomepageVehicleOrder,
} from '@/lib/db/vehicles';
import {
  computeHomepageOrderRevision,
  sortAllVehiclesForAdminOrder,
} from '@/lib/homepage-order';

async function isAdminAuthorized(request: NextRequest): Promise<boolean> {
  const token = request.cookies.get(ADMIN_COOKIE)?.value;
  if (!token) return false;
  return verifySessionToken(token);
}

function invalidateHomepageCaches(): void {
  try {
    revalidatePath('/sr');
    revalidatePath('/[locale]', 'page');
    revalidatePath('/sr/admin/vehicles');
  } catch {
    // Safe no-op outside Next.js request runtime (e.g. unit tests)
  }
}

// GET /api/admin/vehicles/homepage-order — returns all vehicles ordered for the homepage ordering panel
export async function GET(request: NextRequest) {
  if (!(await isAdminAuthorized(request))) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const vehicles = sortAllVehiclesForAdminOrder(await getAllVehicles());
    const revision = computeHomepageOrderRevision(vehicles);
    return NextResponse.json({ success: true, vehicles, revision });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Greška pri učitavanju redosleda vozila.' },
      { status: 500 },
    );
  }
}

// PUT /api/admin/vehicles/homepage-order — atomically saves or resets homepage vehicle order
export async function PUT(request: NextRequest) {
  if (!(await isAdminAuthorized(request))) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      orderedVehicleIds?: unknown;
      reset?: unknown;
      revision?: unknown;
    };
    const expectedRevision =
      typeof body.revision === 'string' && body.revision.length > 0
        ? body.revision
        : undefined;

    if (body.reset === true) {
      const result = await resetHomepageVehicleOrder(expectedRevision);
      invalidateHomepageCaches();
      return NextResponse.json({
        success: true,
        vehicles: result.vehicles,
        revision: result.revision,
      });
    }

    if (!Array.isArray(body.orderedVehicleIds)) {
      return NextResponse.json(
        { success: false, error: 'Lista redosleda vozila je obavezna.' },
        { status: 400 },
      );
    }

    const result = await saveHomepageVehicleOrder(
      body.orderedVehicleIds as string[],
      expectedRevision,
    );
    invalidateHomepageCaches();

    return NextResponse.json({
      success: true,
      vehicles: result.vehicles,
      revision: result.revision,
    });
  } catch (err) {
    if (err instanceof HomepageOrderValidationError) {
      return NextResponse.json({ success: false, error: err.message }, { status: 400 });
    }
    if (err instanceof HomepageOrderConflictError) {
      return NextResponse.json({ success: false, error: err.message }, { status: 409 });
    }
    return NextResponse.json(
      { success: false, error: 'Greška pri čuvanju redosleda vozila.' },
      { status: 500 },
    );
  }
}

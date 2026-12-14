import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApiAccess } from '@/lib/admin-auth';
import { getAllLeads } from '@/lib/db/leads';

// GET /api/admin/leads — list all leads
export async function GET(request: NextRequest) {
  const access = await requireAdminApiAccess(request, 'full');
  if (!access.ok) return access.response;

  try {
    const leads = await getAllLeads();
    return NextResponse.json({ success: true, leads });
  } catch {
    return NextResponse.json({ success: false, error: 'Greška pri učitavanju upita' }, { status: 500 });
  }
}

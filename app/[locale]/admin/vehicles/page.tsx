import { getAllVehicles } from '@/lib/db/vehicles';
import { requireAdminPageSession } from '@/lib/admin-session-server';
import AdminVehiclesClient from '@/components/admin/AdminVehiclesClient';

export const dynamic = 'force-dynamic';

export default async function AdminVehiclesPage({
  params,
}: {
  readonly params?: Promise<{ locale?: string }>;
}) {
  const { locale = 'sr' } = params ? await params : {};
  await requireAdminPageSession(locale, 'full');

  const vehicles = await getAllVehicles();
  return <AdminVehiclesClient vehicles={vehicles} />;
}

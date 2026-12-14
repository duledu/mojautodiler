import VehicleFormClient from '@/components/admin/VehicleFormClient';
import { requireAdminPageSession } from '@/lib/admin-session-server';
import { getActiveDealers } from '@/lib/db/dealers';

export default async function NewVehiclePage({
  params,
}: {
  readonly params?: Promise<{ locale?: string }>;
}) {
  const { locale = 'sr' } = params ? await params : {};
  await requireAdminPageSession(locale, 'full');

  const dealers = await getActiveDealers();
  return <VehicleFormClient mode="new" dealers={dealers} />;
}

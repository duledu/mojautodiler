import AdminDealersClient from '@/components/admin/AdminDealersClient';
import { requireAdminPageSession } from '@/lib/admin-session-server';
import { getAllDealers } from '@/lib/db/dealers';

export const dynamic = 'force-dynamic';

export default async function AdminDealersPage({
  params,
}: {
  readonly params?: Promise<{ locale?: string }>;
}) {
  const { locale = 'sr' } = params ? await params : {};
  await requireAdminPageSession(locale, 'full');

  const dealers = await getAllDealers();
  return <AdminDealersClient dealers={dealers} />;
}

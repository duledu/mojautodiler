import { getAllLeads } from '@/lib/db/leads';
import { requireAdminPageSession } from '@/lib/admin-session-server';
import AdminLeadsClient from '@/components/admin/AdminLeadsClient';

export default async function AdminLeadsPage({
  params,
}: {
  readonly params?: Promise<{ locale?: string }>;
}) {
  const { locale = 'sr' } = params ? await params : {};
  await requireAdminPageSession(locale, 'full');

  const leads = await getAllLeads();
  return <AdminLeadsClient leads={leads} />;
}

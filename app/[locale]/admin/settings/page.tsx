import { getDealerSettings } from '@/lib/db/settings';
import { requireAdminPageSession } from '@/lib/admin-session-server';
import AdminSettingsClient from '@/components/admin/AdminSettingsClient';

export default async function AdminSettingsPage({
  params,
}: {
  readonly params?: Promise<{ locale?: string }>;
}) {
  const { locale = 'sr' } = params ? await params : {};
  await requireAdminPageSession(locale, 'full');

  const dealer = await getDealerSettings();
  return <AdminSettingsClient dealer={dealer} />;
}

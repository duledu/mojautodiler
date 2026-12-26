import type { Metadata } from 'next';
import AdminLayoutShell from '@/components/admin/AdminLayoutShell';
import { getServerAdminSession } from '@/lib/admin-session-server';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: { readonly children: React.ReactNode }) {
  const session = await getServerAdminSession();

  return (
    <AdminLayoutShell
      session={
        session
          ? {
              role: session.role,
              email: session.email,
              name: session.name,
              mustChangePassword: Boolean(session.mustChangePassword),
            }
          : null
      }
    >
      {children}
    </AdminLayoutShell>
  );
}

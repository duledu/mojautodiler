'use client';

import { usePathname } from 'next/navigation';
import type { AdminSessionRole } from '@/lib/admin-auth';
import AdminMobileNav from './AdminMobileNav';
import AdminSidebar from './AdminSidebar';
import AdminTopBar from './AdminTopBar';

export interface AdminShellSessionInfo {
  readonly role: AdminSessionRole;
  readonly email: string;
  readonly name: string;
  readonly mustChangePassword?: boolean;
}

export default function AdminLayoutShell({
  children,
  session = null,
}: {
  readonly children: React.ReactNode;
  readonly session?: AdminShellSessionInfo | null;
}) {
  const pathname = usePathname();

  // Login page: render children without any admin chrome
  if (pathname.endsWith('/admin/login')) {
    return <>{children}</>;
  }

  return (
    <div className="flex min-h-screen bg-[#F3F1EC]">
      <AdminSidebar session={session} />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <AdminTopBar session={session} />
        <main className="flex-1 overflow-y-auto pb-16 lg:pb-0">
          {children}
        </main>
      </div>
      <AdminMobileNav session={session} />
    </div>
  );
}

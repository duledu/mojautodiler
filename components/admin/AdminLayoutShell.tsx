'use client';

import { useEffect } from 'react';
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

const CHUNK_RELOAD_KEY = 'mad_admin_chunk_reload_ts';
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

function triggerGuardedChunkReload() {
  try {
    const raw = window.sessionStorage.getItem(CHUNK_RELOAD_KEY);
    const last = raw ? Number(raw) : 0;
    const now = Date.now();
    if (Number.isFinite(last) && now - last < CHUNK_RELOAD_COOLDOWN_MS) return;
    window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
    window.location.reload();
  } catch {
    // Ignore storage access errors in restricted contexts
  }
}

export default function AdminLayoutShell({
  children,
  session = null,
}: {
  readonly children: React.ReactNode;
  readonly session?: AdminShellSessionInfo | null;
}) {
  const pathname = usePathname();

  useEffect(() => {
    const handleScriptError = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (!target || target.tagName !== 'SCRIPT') return;
      const src = target.getAttribute('src') ?? '';
      if (src.includes('/_next/static/chunks/')) {
        triggerGuardedChunkReload();
      }
    };

    const handleRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason as { name?: unknown; message?: unknown } | string | null;
      const name = typeof reason === 'object' && reason ? String(reason.name ?? '') : '';
      const message =
        typeof reason === 'string'
          ? reason
          : typeof reason === 'object' && reason
            ? String(reason.message ?? '')
            : '';
      if (
        name === 'ChunkLoadError' ||
        message.includes('Loading chunk') ||
        message.includes('Failed to fetch dynamically imported module')
      ) {
        triggerGuardedChunkReload();
      }
    };

    window.addEventListener('error', handleScriptError, true);
    window.addEventListener('unhandledrejection', handleRejection);
    return () => {
      window.removeEventListener('error', handleScriptError, true);
      window.removeEventListener('unhandledrejection', handleRejection);
    };
  }, []);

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

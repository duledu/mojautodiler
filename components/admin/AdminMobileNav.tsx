'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BookOpen,
  Building2,
  Car,
  FilePlus2,
  FileText,
  LayoutDashboard,
  MessageSquare,
  Settings,
  UserCog,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { AdminShellSessionInfo } from './AdminLayoutShell';

export default function AdminMobileNav({
  session,
}: {
  readonly session?: AdminShellSessionInfo | null;
}) {
  const pathname = usePathname();
  const locale = pathname.split('/')[1] || 'sr';
  const isBlogEditor = session?.role === 'BLOG_EDITOR';

  const links = isBlogEditor
    ? [
        { href: `/${locale}/admin/blog`, icon: BookOpen, label: 'Magazin', exact: true },
        { href: `/${locale}/admin/blog/new`, icon: FilePlus2, label: 'Novi', exact: true },
        { href: `/${locale}/admin/blog/account`, icon: UserCog, label: 'Nalog', exact: true },
      ]
    : [
        { href: `/${locale}/admin`, icon: LayoutDashboard, label: 'Dashboard', exact: true },
        { href: `/${locale}/admin/vehicles`, icon: Car, label: 'Vozila' },
        { href: `/${locale}/admin/blog`, icon: FileText, label: 'Magazin' },
        { href: `/${locale}/admin/dealers`, icon: Building2, label: 'Partneri' },
        { href: `/${locale}/admin/leads`, icon: MessageSquare, label: 'Upiti' },
        { href: `/${locale}/admin/settings`, icon: Settings, label: 'Više' },
      ];

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-white/10 bg-[#11100E] lg:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="flex">
        {links.map(({ href, icon: Icon, label, exact }) => {
          const isActive = exact
            ? pathname === href
            : pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                'flex min-h-[58px] flex-1 flex-col items-center justify-center gap-1 py-2 text-[10px] font-bold uppercase tracking-[0.1em] transition-colors',
                isActive ? 'text-[var(--accent)]' : 'text-white/45 hover:text-white/75',
              )}
              style={{ fontFamily: 'var(--font-display)' }}
            >
              <Icon size={20} />
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

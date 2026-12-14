'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Image from 'next/image';
import {
  BookOpen,
  Building2,
  Car,
  ExternalLink,
  FilePlus2,
  FileText,
  LayoutDashboard,
  MessageSquare,
  Network,
  Settings,
  UserCog,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { AdminShellSessionInfo } from './AdminLayoutShell';
import AdminCarVerticalDealerShortcut from './AdminCarVerticalDealerShortcut';

export default function AdminSidebar({
  session,
}: {
  readonly session?: AdminShellSessionInfo | null;
}) {
  const pathname = usePathname();
  const locale = pathname.split('/')[1] || 'sr';
  const isBlogEditor = session?.role === 'BLOG_EDITOR';

  const links = isBlogEditor
    ? [
        { href: `/${locale}/admin/blog`, icon: BookOpen, label: 'Auto magazin', exact: true },
        { href: `/${locale}/admin/blog/new`, icon: FilePlus2, label: 'Novi članak', exact: true },
        { href: `/${locale}/admin/blog/account`, icon: UserCog, label: 'Moj nalog', exact: true },
      ]
    : [
        { href: `/${locale}/admin`, icon: LayoutDashboard, label: 'Dashboard', exact: true },
        { href: `/${locale}/admin/vehicles`, icon: Car, label: 'Vozila' },
        { href: `/${locale}/admin/blog`, icon: FileText, label: 'Auto magazin' },
        { href: `/${locale}/admin/dealers`, icon: Building2, label: 'Partneri' },
        { href: `/${locale}/admin/leads`, icon: MessageSquare, label: 'Upiti' },
        { href: `/${locale}/admin/settings`, icon: Settings, label: 'Podešavanja' },
      ];

  return (
    <aside className="sticky top-0 hidden h-screen w-[17rem] shrink-0 border-r border-black/10 bg-[#11100E] p-4 text-white lg:flex lg:flex-col">
      <Link
        href={isBlogEditor ? `/${locale}/admin/blog` : `/${locale}/admin`}
        className="mb-8 flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3"
      >
        <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl">
          <Image
            src="/brand-logo.png"
            alt="Moj Auto Diler"
            width={40}
            height={40}
            className="h-full w-full object-contain"
          />
        </div>
        <div className="min-w-0">
          <div
            className="truncate font-bold leading-none text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Moj Auto Diler
          </div>
          <div className="mt-1 truncate text-[10px] uppercase tracking-[0.16em] text-white/50">
            {isBlogEditor ? 'Auto magazin' : 'Admin Panel'}
          </div>
        </div>
      </Link>

      <div className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-white/40">
        {isBlogEditor ? 'Redakcija' : 'Upravljanje'}
      </div>
      <nav className="flex-1 space-y-1.5">
        {links.map(({ href, icon: Icon, label, exact }) => {
          const isActive = exact
            ? pathname === href
            : pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                'group flex items-center gap-3 rounded-2xl px-3.5 py-3 text-sm font-semibold transition',
                isActive
                  ? 'bg-white text-[#11100E] shadow-[0_14px_32px_rgba(0,0,0,0.22)]'
                  : 'text-white/68 hover:bg-white/[0.065] hover:text-white',
              )}
              style={{ fontFamily: 'var(--font-display)' }}
            >
              <Icon
                size={18}
                className={cn(
                  'shrink-0',
                  isActive
                    ? 'text-[var(--accent)]'
                    : 'text-white/48 group-hover:text-[var(--accent)]',
                )}
              />
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="space-y-1 border-t border-white/10 pt-4">
        {!isBlogEditor && (
          <>
            <AdminCarVerticalDealerShortcut variant="sidebar" />
            <a
              href="https://www.mojautodiler.com/sitemap.xml"
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center gap-3 rounded-2xl px-3.5 py-3 text-sm font-semibold text-white/62 transition hover:bg-white/[0.065] hover:text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              <Network
                size={17}
                className="shrink-0 text-white/42 transition group-hover:text-[var(--accent)]"
              />
              XML Sitemap
            </a>
          </>
        )}
        <Link
          href={isBlogEditor ? `/${locale}/blog` : `/${locale}`}
          target="_blank"
          className="flex items-center gap-3 rounded-2xl px-3.5 py-3 text-sm font-semibold text-white/62 transition hover:bg-white/[0.065] hover:text-white"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          <ExternalLink size={17} className="text-white/42" />
          {isBlogEditor ? 'Javni Auto magazin' : 'Pogledaj sajt'}
        </Link>
      </div>
    </aside>
  );
}

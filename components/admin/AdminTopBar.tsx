'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Image from 'next/image';
import { Bell, ChevronRight, ExternalLink, LogOut, Network, UserCog } from 'lucide-react';
import { mockLeads } from '@/data/leads';
import type { AdminShellSessionInfo } from './AdminLayoutShell';

const breadcrumbMap: Record<string, string> = {
  admin: 'Dashboard',
  vehicles: 'Vozila',
  blog: 'Auto magazin',
  account: 'Moj nalog',
  dealers: 'Partneri',
  leads: 'Upiti',
  settings: 'Podešavanja',
  new: 'Novo',
  edit: 'Uredi',
  preview: 'Pregled',
};

async function handleLogout(locale: string) {
  try {
    await fetch('/api/admin/auth/logout', { method: 'POST' });
  } finally {
    // Always navigate to login, even if the network call fails
    window.location.href = `/${locale}/admin/login`;
  }
}

export default function AdminTopBar({
  session,
}: {
  readonly session?: AdminShellSessionInfo | null;
}) {
  const pathname = usePathname();
  const segments = pathname.split('/').filter(Boolean);
  const locale = segments[0] || 'sr';
  const adminSegments = segments.slice(2);
  const isBlogEditor = session?.role === 'BLOG_EDITOR';
  const newLeads = isBlogEditor
    ? 0
    : mockLeads.filter((lead) => lead.status === 'novo').length;

  const rootCrumb = isBlogEditor
    ? { label: 'Auto magazin', href: `/${locale}/admin/blog` }
    : { label: 'Admin', href: `/${locale}/admin` };

  const effectiveSegments = isBlogEditor
    ? adminSegments.filter((seg, idx) => !(idx === 0 && seg === 'blog'))
    : adminSegments;

  const crumbs = [
    rootCrumb,
    ...effectiveSegments.map((segment, index) => ({
      label: breadcrumbMap[segment] || segment,
      href: isBlogEditor
        ? `/${locale}/admin/blog/${effectiveSegments.slice(0, index + 1).join('/')}`
        : `/${locale}/admin/${effectiveSegments.slice(0, index + 1).join('/')}`,
    })),
  ];

  const currentPageLabel = crumbs.at(-1)?.label ?? (isBlogEditor ? 'Auto magazin' : 'Admin');

  return (
    <header className="sticky top-0 z-30 shrink-0 border-b border-black/10 bg-white/92 px-4 py-3 backdrop-blur-md lg:px-6">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          {/* Desktop: full breadcrumb */}
          <nav className="hidden items-center gap-1 text-sm lg:flex" aria-label="Breadcrumb">
            {crumbs.map((crumb, index) => (
              <span key={crumb.href} className="flex items-center gap-1">
                {index > 0 && (
                  <ChevronRight size={14} className="text-[var(--color-text-placeholder)]" />
                )}
                {index === crumbs.length - 1 ? (
                  <span className="font-bold text-[var(--color-text)]">{crumb.label}</span>
                ) : (
                  <Link
                    href={crumb.href}
                    className="text-[var(--color-text-muted)] transition hover:text-[var(--accent-dark)]"
                  >
                    {crumb.label}
                  </Link>
                )}
              </span>
            ))}
          </nav>

          {/* Mobile: logo + current page name */}
          <div className="flex items-center gap-2.5 lg:hidden">
            <div className="h-7 w-7 shrink-0 overflow-hidden rounded-lg">
              <Image
                src="/brand-logo.png"
                alt="Moj Auto Diler"
                width={28}
                height={28}
                className="h-full w-full object-contain"
              />
            </div>
            <span
              className="truncate font-black text-(--color-text)"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {currentPageLabel}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {session?.email && (
            <Link
              href={`/${locale}/admin/blog/account`}
              className="hidden items-center gap-1.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-2)]/70 px-3 py-2 text-xs font-semibold text-[var(--color-text-2)] transition hover:border-[var(--accent-border)] sm:inline-flex"
              title="Podešavanja naloga"
            >
              <UserCog size={13} className="text-[var(--accent-dark)]" />
              <span className="max-w-[140px] truncate">{session.name || session.email}</span>
              <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-dark)]">
                {isBlogEditor ? 'Urednik' : 'Admin'}
              </span>
            </Link>
          )}

          {!isBlogEditor && newLeads > 0 && (
            <Link
              href={`/${locale}/admin/leads`}
              className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 transition hover:bg-amber-100"
            >
              <Bell size={14} />
              <span className="hidden sm:inline">
                {newLeads} {newLeads === 1 ? 'novi upit' : 'nova upita'}
              </span>
              <span className="sm:hidden">{newLeads}</span>
            </Link>
          )}

          {!isBlogEditor && (
            <a
              href="https://www.mojautodiler.com/sitemap.xml"
              target="_blank"
              rel="noopener noreferrer"
              title="XML Sitemap"
              aria-label="XML Sitemap"
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--color-border)] bg-white px-3 py-2 text-xs font-bold text-[var(--color-text-muted)] transition hover:border-[var(--accent-border)] hover:text-[var(--accent-dark)] lg:hidden"
            >
              <Network size={13} />
              <span className="hidden sm:inline">XML Sitemap</span>
            </a>
          )}

          <Link
            href={isBlogEditor ? `/${locale}/blog` : `/${locale}`}
            target="_blank"
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--color-border)] bg-white px-3 py-2 text-xs font-bold text-[var(--color-text-muted)] transition hover:border-[var(--accent-border)] hover:text-[var(--accent-dark)]"
          >
            <ExternalLink size={13} />
            <span className="hidden sm:inline">
              {isBlogEditor ? 'Auto magazin' : 'Pogledaj sajt'}
            </span>
          </Link>
          <button
            type="button"
            onClick={() => handleLogout(locale)}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--color-border)] bg-white px-3 py-2 text-xs font-bold text-[var(--color-text-muted)] transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
            title="Odjava"
            suppressHydrationWarning
          >
            <LogOut size={13} />
            <span className="hidden sm:inline">Odjava</span>
          </button>
        </div>
      </div>
    </header>
  );
}

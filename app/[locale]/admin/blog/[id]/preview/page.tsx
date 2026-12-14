import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Edit2, ShieldAlert } from 'lucide-react';
import { canAccessFullAdmin } from '@/lib/admin-auth';
import { requireAdminPageSession } from '@/lib/admin-session-server';
import {
  getBlogPostByIdForAdmin,
  getRelatedAvailableVehiclesForPost,
} from '@/lib/db/blog';
import { formatBelgradeDateTime } from '@/lib/blog-timezone';
import BlogContentRenderer from '@/components/blog/BlogContentRenderer';
import VehicleCard from '@/components/vehicle/VehicleCard';
import { getTranslations } from '@/lib/i18n';
import { getBlogTrackingId } from '@/lib/blog-tracking';
import type { Metadata } from 'next';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Admin Pregled Članka',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminBlogPreviewPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ locale: string; id: string }>;
  readonly searchParams: Promise<{ version?: string; device?: string }>;
}) {
  const { locale, id } = await params;
  const sp = await searchParams;
  const session = await requireAdminPageSession(locale, 'blog');

  const post = await getBlogPostByIdForAdmin(id);
  if (!post) notFound();

  const showLive = sp.version === 'live' || !post.workingDraft;
  const activeView = showLive || !post.workingDraft ? post : post.workingDraft;
  const isMobilePreview = sp.device === 'mobile';

  const canShowVehicles = canAccessFullAdmin(session.role);
  const relatedVehicles = canShowVehicles
    ? await getRelatedAvailableVehiclesForPost({
        postId: post.id,
        relatedBrand: post.relatedBrand,
        relatedModel: post.relatedModel,
        limit: 4,
      }).catch(() => [])
    : [];

  const t = getTranslations('sr');
  const trackingId = getBlogTrackingId(post);

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 lg:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-bold text-amber-900">
        <div className="flex items-center gap-2">
          <ShieldAlert size={16} className="shrink-0" />
          <span>
            INTERNI PREGLED {trackingId ? `[${trackingId}]` : ''}:{' '}
            {post.editorialStatus === 'scheduled' && post.publishedAt
              ? `ZAKAZANO (${formatBelgradeDateTime(post.publishedAt, { includeTimeZoneLabel: true })})`
              : post.status.toUpperCase()}
            {post.hasWorkingDraft && !showLive ? ' (Radna verzija)' : ''}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {post.hasWorkingDraft && (
            <div className="inline-flex rounded-xl border border-amber-300 bg-white p-0.5">
              <Link
                href={`/${locale}/admin/blog/${post.id}/preview?version=draft&device=${isMobilePreview ? 'mobile' : 'desktop'}`}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                  !showLive ? 'bg-[#11100E] text-white' : 'text-amber-900'
                }`}
              >
                Radna verzija
              </Link>
              <Link
                href={`/${locale}/admin/blog/${post.id}/preview?version=live&device=${isMobilePreview ? 'mobile' : 'desktop'}`}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                  showLive ? 'bg-[#11100E] text-white' : 'text-amber-900'
                }`}
              >
                Javna verzija
              </Link>
            </div>
          )}

          <div className="inline-flex rounded-xl border border-amber-300 bg-white p-0.5">
            <Link
              href={`/${locale}/admin/blog/${post.id}/preview?version=${showLive ? 'live' : 'draft'}&device=desktop`}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                !isMobilePreview ? 'bg-[#11100E] text-white' : 'text-amber-900'
              }`}
            >
              Računar
            </Link>
            <Link
              href={`/${locale}/admin/blog/${post.id}/preview?version=${showLive ? 'live' : 'draft'}&device=mobile`}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                isMobilePreview ? 'bg-[#11100E] text-white' : 'text-amber-900'
              }`}
            >
              Telefon (375px)
            </Link>
          </div>

          <Link
            href={`/${locale}/admin/blog`}
            className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100"
          >
            <ArrowLeft size={13} />
            Lista
          </Link>
          <Link
            href={`/${locale}/admin/blog/${post.id}/edit`}
            className="inline-flex items-center gap-1 rounded-xl bg-[#11100E] px-3 py-1.5 text-xs font-bold text-white hover:bg-black/85"
          >
            <Edit2 size={13} />
            Uredi
          </Link>
        </div>
      </div>

      <div className={isMobilePreview ? 'mx-auto max-w-[375px]' : ''}>
        <article className="rounded-3xl border border-[var(--color-border)] bg-white p-5 sm:p-8 lg:p-10">
          <header className="mx-auto max-w-3xl space-y-3 border-b border-[var(--color-border)] pb-6">
            <div className="text-xs font-bold uppercase tracking-wider text-[var(--accent-dark)]">
              {post.category?.name ?? 'Auto magazin'} • {activeView.authorName}
            </div>
            <h1
              className={
                isMobilePreview
                  ? 'text-2xl font-extrabold text-[var(--color-text)]'
                  : 'text-3xl font-extrabold text-[var(--color-text)]'
              }
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {activeView.title}
            </h1>
            <p className="text-base leading-relaxed text-[var(--color-text-muted)]">
              {activeView.excerpt}
            </p>
            {(activeView.tags ?? []).length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {(activeView.tags ?? []).map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface-2)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--color-text-2)]"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </header>

          {activeView.featuredImage && (
            <div className="mx-auto my-6 max-w-3xl overflow-hidden rounded-2xl border border-[var(--color-border)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeView.featuredImage}
                alt={activeView.featuredImageAlt || activeView.title}
                className="max-h-[480px] w-full object-cover"
              />
            </div>
          )}

          <div className="mx-auto mt-6 max-w-3xl">
            <BlogContentRenderer document={activeView.content} />
          </div>
        </article>
      </div>

      {relatedVehicles.length > 0 && (
        <section className="rounded-3xl border border-[var(--color-border)] bg-white p-6">
          <h2
            className="mb-4 text-lg font-extrabold text-[var(--color-text)]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Povezana dostupna vozila ({relatedVehicles.length})
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {relatedVehicles.map((vehicle) => (
              <VehicleCard
                key={vehicle.id}
                vehicle={vehicle}
                locale="sr"
                t={t}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

'use client';

import { useState } from 'react';
import { Monitor, Smartphone, X, Calendar, Tag, User } from 'lucide-react';
import BlogContentRenderer from '@/components/blog/BlogContentRenderer';
import { formatBelgradeDateTime } from '@/lib/blog-timezone';
import type { BlogContentDocument } from '@/types/blog';

export interface PreviewArticleSnapshot {
  readonly title: string;
  readonly slug: string;
  readonly excerpt: string;
  readonly content: BlogContentDocument;
  readonly featuredImage: string | null;
  readonly featuredImageAlt: string | null;
  readonly categoryName: string | null;
  readonly authorName: string;
  readonly tags: readonly string[];
  readonly publishedAt?: string | null;
}

interface Props {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly draftSnapshot: PreviewArticleSnapshot;
  readonly liveSnapshot?: PreviewArticleSnapshot | null;
  readonly initialDevice?: 'desktop' | 'mobile';
}

export default function BlogPreviewModal({
  open,
  onClose,
  draftSnapshot,
  liveSnapshot = null,
  initialDevice = 'desktop',
}: Props) {
  const [device, setDevice] = useState<'desktop' | 'mobile'>(initialDevice);
  const [versionMode, setVersionMode] = useState<'draft' | 'live'>('draft');

  if (!open) return null;

  const active =
    liveSnapshot && versionMode === 'live' ? liveSnapshot : draftSnapshot;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Pregled članka"
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#11100E] px-4 py-3 text-white">
        <div className="flex flex-wrap items-center gap-3">
          <span
            className="text-sm font-extrabold tracking-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Pregled članka
          </span>

          {liveSnapshot && (
            <div className="inline-flex rounded-xl border border-white/15 bg-white/5 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setVersionMode('draft')}
                className={`rounded-lg px-3 py-1 font-bold transition ${
                  versionMode === 'draft'
                    ? 'bg-white text-[#11100E]'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                Radna verzija
              </button>
              <button
                type="button"
                onClick={() => setVersionMode('live')}
                className={`rounded-lg px-3 py-1 font-bold transition ${
                  versionMode === 'live'
                    ? 'bg-white text-[#11100E]'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                Javna verzija
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-white/15 bg-white/5 p-0.5 text-xs">
            <button
              type="button"
              data-testid="preview-device-desktop"
              onClick={() => setDevice('desktop')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold transition ${
                device === 'desktop'
                  ? 'bg-[var(--accent)] text-white'
                  : 'text-white/75 hover:text-white'
              }`}
            >
              <Monitor size={14} />
              <span className="hidden sm:inline">Računar</span>
            </button>
            <button
              type="button"
              data-testid="preview-device-mobile"
              onClick={() => setDevice('mobile')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold transition ${
                device === 'mobile'
                  ? 'bg-[var(--accent)] text-white'
                  : 'text-white/75 hover:text-white'
              }`}
            >
              <Smartphone size={14} />
              <span className="hidden sm:inline">Telefon (375px)</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-white/20"
          >
            <X size={14} />
            Zatvori
          </button>
        </div>
      </div>

      {/* Preview Canvas */}
      <div className="flex-1 overflow-y-auto bg-[#E8E6E1] p-4 sm:p-6">
        <div
          data-testid="preview-viewport-frame"
          className={`mx-auto overflow-hidden rounded-3xl border border-black/10 bg-[#F7F7F9] shadow-2xl transition-all ${
            device === 'mobile' ? 'max-w-[375px]' : 'max-w-4xl'
          }`}
        >
          <div className="border-b border-[var(--color-border)] bg-white px-4 py-2.5 text-[11px] font-semibold text-[var(--color-text-muted)]">
            mojautodiler.com/sr/blog/{active.slug || '...'}
          </div>

          <div className={device === 'mobile' ? 'p-4' : 'p-6 sm:p-10'}>
            <article className="rounded-3xl border border-[var(--color-border)] bg-white p-5 sm:p-8">
              <header className="space-y-3 border-b border-[var(--color-border)] pb-6">
                {active.categoryName && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-1 text-[11px] font-bold text-[var(--accent-dark)]">
                    <Tag size={11} />
                    {active.categoryName}
                  </span>
                )}

                <h1
                  className={
                    device === 'mobile'
                      ? 'text-2xl font-extrabold leading-tight text-[var(--color-text)]'
                      : 'text-3xl font-extrabold leading-tight text-[var(--color-text)] sm:text-4xl'
                  }
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {active.title || 'Naslov članka'}
                </h1>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--color-text-muted)]">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <User size={12} className="text-[var(--accent)]" />
                    {active.authorName || 'Moj Auto Diler'}
                  </span>
                  {active.publishedAt && (
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <Calendar size={12} className="text-[var(--accent)]" />
                      {formatBelgradeDateTime(active.publishedAt, {
                        includeTimeZoneLabel: true,
                      })}
                    </span>
                  )}
                </div>

                <p className="text-sm leading-relaxed font-medium text-[var(--color-text-muted)] sm:text-base">
                  {active.excerpt || 'Kratak uvod članka...'}
                </p>

                {active.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {active.tags.map((tag) => (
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

              {active.featuredImage && (
                <div className="my-6 overflow-hidden rounded-2xl border border-[var(--color-border)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={active.featuredImage}
                    alt={active.featuredImageAlt || active.title}
                    className="max-h-[420px] w-full object-cover"
                  />
                </div>
              )}

              <div className="mt-6">
                <BlogContentRenderer document={active.content} />
              </div>
            </article>
          </div>
        </div>
      </div>
    </div>
  );
}

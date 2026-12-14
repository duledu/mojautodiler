'use client';

import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  History,
  RotateCcw,
  User,
  X,
} from 'lucide-react';
import BlogContentRenderer from '@/components/blog/BlogContentRenderer';
import { formatBelgradeDateTime } from '@/lib/blog-timezone';
import type { BlogPostAdminDetail, BlogPostRevisionItem } from '@/types/blog';

interface Props {
  readonly open: boolean;
  readonly postId: string;
  readonly isLivePublished: boolean;
  readonly onClose: () => void;
  readonly onRestored: (post: BlogPostAdminDetail) => void;
}

const ACTION_LABELS: Record<string, string> = {
  create: 'Kreiran nacrt',
  save: 'Sačuvane izmene',
  publish: 'Objavljeno',
  schedule: 'Zakazano',
  unpublish: 'Povučeno u nacrt',
  publish_draft: 'Objavljene izmene',
  archive: 'Arhivirano',
  restore: 'Vraćena revizija',
};

export default function BlogRevisionsDrawer({
  open,
  postId,
  isLivePublished,
  onClose,
  onRestored,
}: Props) {
  const [revisions, setRevisions] = useState<BlogPostRevisionItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !postId) return;
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setError(null);
      setConfirmRestore(false);
      try {
        const res = await fetch(`/api/admin/blog/${postId}/revisions`);
        const data = (await res.json().catch(() => ({}))) as {
          revisions?: BlogPostRevisionItem[];
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || `Greška (${res.status})`);
        if (!cancelled) {
          const list = data.revisions ?? [];
          setRevisions(list);
          setSelectedId(list[0]?.id ?? null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Greška pri učitavanju revizija.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [open, postId]);

  if (!open) return null;

  const selected = revisions.find((r) => r.id === selectedId) ?? revisions[0] ?? null;

  const handleRestore = async () => {
    if (!selected) return;
    setRestoring(true);
    setError(null);

    try {
      const res = await fetch(
        `/api/admin/blog/${postId}/revisions/${selected.id}/restore`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: isLivePublished ? 'working_draft' : 'live',
          }),
        },
      );
      const data = (await res.json().catch(() => ({}))) as {
        post?: BlogPostAdminDetail;
        error?: string;
      };
      if (!res.ok || !data.post) {
        throw new Error(data.error || `Greška pri vraćanju revizije (${res.status}).`);
      }
      onRestored(data.post);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Greška pri vraćanju revizije.');
    } finally {
      setRestoring(false);
      setConfirmRestore(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Istorija revizija članka"
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-[var(--color-border)] bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--color-border)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <History size={18} className="text-[var(--accent-dark)]" />
            <div>
              <h2
                className="text-base font-extrabold text-[var(--color-text)]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Istorija revizija članka
              </h2>
              <p className="text-xs text-[var(--color-text-muted)]">
                Pregled prethodnih sačuvanih verzija i vraćanje u editor
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--color-border)] px-3 py-1.5 text-xs font-bold text-[var(--color-text-2)] hover:bg-[var(--color-surface-2)]"
          >
            <X size={14} />
            Zatvori
          </button>
        </div>

        {error && (
          <div className="mx-5 mt-4 flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
            <AlertCircle size={15} />
            <span>{error}</span>
          </div>
        )}

        <div className="grid min-h-0 flex-1 overflow-hidden md:grid-cols-[290px_1fr]">
          {/* Left Timeline */}
          <div className="overflow-y-auto border-b border-[var(--color-border)] bg-[var(--color-surface-2)]/50 p-3 md:border-r md:border-b-0">
            {loading ? (
              <p className="p-4 text-xs text-[var(--color-text-muted)]">
                Učitavanje revizija...
              </p>
            ) : revisions.length === 0 ? (
              <p className="p-4 text-xs text-[var(--color-text-muted)]">
                Još nema zabeleženih revizija za ovaj članak.
              </p>
            ) : (
              <div className="space-y-2">
                {revisions.map((rev) => {
                  const isActive = selected?.id === rev.id;
                  return (
                    <button
                      key={rev.id}
                      type="button"
                      data-testid={`revision-item-${rev.revisionNumber}`}
                      onClick={() => {
                        setSelectedId(rev.id);
                        setConfirmRestore(false);
                      }}
                      className={`w-full rounded-2xl border p-3 text-left transition ${
                        isActive
                          ? 'border-[var(--accent)] bg-white shadow-xs'
                          : 'border-[var(--color-border)] bg-white/75 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-extrabold text-[var(--accent-dark)]">
                          Revizija #{rev.revisionNumber}
                        </span>
                        <span className="rounded-full bg-[var(--color-surface-2)] px-2 py-0.5 text-[10px] font-bold text-[var(--color-text-2)]">
                          {ACTION_LABELS[rev.action] ?? rev.action}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-1 text-xs font-bold text-[var(--color-text)]">
                        {rev.title}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-[var(--color-text-muted)]">
                        <span className="inline-flex items-center gap-1">
                          <Clock size={10} />
                          {formatBelgradeDateTime(rev.createdAt)}
                        </span>
                        {(rev.createdByName || rev.createdByEmail) && (
                          <span className="inline-flex items-center gap-1">
                            <User size={10} />
                            {rev.createdByName || rev.createdByEmail}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Revision Preview */}
          <div className="flex min-h-0 flex-col overflow-hidden">
            {selected ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] bg-white px-5 py-3">
                  <div className="text-xs text-[var(--color-text-muted)]">
                    <span className="font-bold text-[var(--color-text)]">
                      Revizija #{selected.revisionNumber}
                    </span>{' '}
                    ({formatBelgradeDateTime(selected.createdAt, { includeTimeZoneLabel: true })})
                  </div>

                  {confirmRestore ? (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs">
                      <span className="font-bold text-amber-900">
                        {isLivePublished
                          ? 'Vrati u radnu verziju (javni članak ostaje neizmenjen)?'
                          : 'Vrati ovu reviziju u editor?'}
                      </span>
                      <button
                        type="button"
                        data-testid="confirm-restore-revision-btn"
                        disabled={restoring}
                        onClick={handleRestore}
                        className="rounded-lg bg-[#11100E] px-2.5 py-1 font-bold text-white disabled:opacity-50"
                      >
                        {restoring ? 'Vraćanje...' : 'Potvrdi'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRestore(false)}
                        className="px-2 py-1 font-semibold text-gray-600"
                      >
                        Otkaži
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="restore-revision-btn"
                      onClick={() => setConfirmRestore(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#11100E] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-black/85"
                    >
                      <RotateCcw size={13} />
                      Vrati ovu reviziju
                    </button>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto p-5">
                  <div className="space-y-4">
                    <div className="rounded-2xl bg-[var(--color-surface-2)]/60 p-4 text-xs">
                      <div className="font-bold text-[var(--color-text)]">
                        {selected.title}
                      </div>
                      <div className="mt-1 text-[var(--color-text-muted)]">
                        Slug: /sr/blog/{selected.slug} • Autor: {selected.authorName}
                      </div>
                      {selected.tags.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {selected.tags.map((t) => (
                            <span
                              key={t}
                              className="rounded-full border border-[var(--color-border)] bg-white px-2 py-0.5 text-[10px] font-semibold"
                            >
                              #{t}
                            </span>
                          ))}
                        </div>
                      )}
                      <p className="mt-2 text-[var(--color-text-2)]">{selected.excerpt}</p>
                    </div>

                    <div className="rounded-2xl border border-[var(--color-border)] p-4">
                      <BlogContentRenderer document={selected.content} />
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-xs text-[var(--color-text-muted)]">
                <CheckCircle2 size={24} className="text-[var(--accent)]" />
                <span>Izaberite reviziju iz liste za pregled sadržaja.</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

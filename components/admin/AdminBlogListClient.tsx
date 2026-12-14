'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  AlertCircle,
  Archive,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit2,
  ExternalLink,
  Eye,
  FilePenLine,
  FileText,
  FolderPlus,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Tag,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { slugifySr } from '@/lib/utils';
import { getBlogTrackingId } from '@/lib/blog-tracking';
import { formatBelgradeDateTime } from '@/lib/blog-timezone';
import type {
  BlogCategory,
  BlogEditorialStatus,
  BlogPostAdminSummary,
  BlogPostStatus,
  BlogTagSummary,
} from '@/types/blog';

interface Props {
  readonly initialPosts: BlogPostAdminSummary[];
  readonly initialCategories: BlogCategory[];
  readonly initialTags?: BlogTagSummary[];
}

function getEditorialStatus(post: BlogPostAdminSummary): BlogEditorialStatus {
  if (post.editorialStatus) return post.editorialStatus;
  if (post.status === 'archived') return 'archived';
  if (post.status === 'draft') return 'draft';
  if (post.publishedAt && new Date(post.publishedAt).getTime() > Date.now()) {
    return 'scheduled';
  }
  return 'published';
}

const EDITORIAL_STATUS_BADGE: Record<
  BlogEditorialStatus,
  { label: string; cls: string }
> = {
  draft: {
    label: 'Nacrt',
    cls: 'bg-amber-50 text-amber-800 border border-amber-200',
  },
  scheduled: {
    label: 'Zakazano',
    cls: 'bg-blue-50 text-blue-700 border border-blue-200',
  },
  published: {
    label: 'Objavljeno',
    cls: 'bg-green-50 text-green-700 border border-green-200',
  },
  archived: {
    label: 'Arhivirano',
    cls: 'bg-gray-100 text-gray-600 border border-gray-200',
  },
};

const PAGE_SIZE = 10;

export default function AdminBlogListClient({
  initialPosts,
  initialCategories,
  initialTags = [],
}: Props) {
  const pathname = usePathname();
  const locale = pathname.split('/')[1] || 'sr';

  const [posts, setPosts] = useState<BlogPostAdminSummary[]>(initialPosts);
  const [categories, setCategories] = useState<BlogCategory[]>(initialCategories);
  const [tags, setTags] = useState<BlogTagSummary[]>(initialTags);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | BlogEditorialStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [authorFilter, setAuthorFilter] = useState<string>('all');
  const [page, setPage] = useState(1);

  const [confirmAction, setConfirmAction] = useState<{
    post: BlogPostAdminSummary;
    type: 'publish' | 'unpublish' | 'archive';
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Category Manager state
  const [activeToolPanel, setActiveToolPanel] = useState<'none' | 'categories' | 'tags'>('none');
  const [catName, setCatName] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catSaving, setCatSaving] = useState(false);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatName, setEditingCatName] = useState('');
  const [editingCatSlug, setEditingCatSlug] = useState('');
  const [deletingCatId, setDeletingCatId] = useState<string | null>(null);

  // Tag Manager state
  const [editingTagName, setEditingTagName] = useState<string | null>(null);
  const [nextTagName, setNextTagName] = useState('');
  const [tagBusy, setTagBusy] = useState(false);

  const distinctAuthors = Array.from(
    new Set(posts.map((p) => p.authorName.trim()).filter(Boolean)),
  ).sort((a, b) => a.localeCompare(b, 'sr-Latn-RS'));

  const counts = {
    all: posts.length,
    draft: posts.filter((p) => getEditorialStatus(p) === 'draft').length,
    scheduled: posts.filter((p) => getEditorialStatus(p) === 'scheduled').length,
    published: posts.filter((p) => getEditorialStatus(p) === 'published').length,
    archived: posts.filter((p) => getEditorialStatus(p) === 'archived').length,
  };

  const recentlyEdited = [...posts]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 4);

  const filtered = posts.filter((post) => {
    const edStatus = getEditorialStatus(post);
    if (statusFilter !== 'all' && edStatus !== statusFilter) return false;
    if (categoryFilter !== 'all' && post.categoryId !== categoryFilter) {
      return false;
    }
    if (authorFilter !== 'all' && post.authorName !== authorFilter) {
      return false;
    }
    const q = search.trim().toLowerCase();
    const trackingId = getBlogTrackingId(post);
    if (
      q &&
      !post.title.toLowerCase().includes(q) &&
      !post.slug.toLowerCase().includes(q) &&
      !post.excerpt.toLowerCase().includes(q) &&
      (!trackingId || !trackingId.toLowerCase().includes(q))
    ) {
      return false;
    }
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginated = filtered.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  const updatePostStatus = async (
    id: string,
    nextStatus: BlogPostStatus,
    extra?: { publishedAt?: string | null },
  ) => {
    setBusyId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/blog/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: nextStatus,
          ...(extra?.publishedAt !== undefined ? { publishedAt: extra.publishedAt } : {}),
          saveMode: 'manual',
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        post?: BlogPostAdminSummary;
        error?: string;
      };
      if (!res.ok || !data.post) {
        throw new Error(data.error || `Greška (${res.status})`);
      }
      setPosts((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...data.post } : item)),
      );
      setConfirmAction(null);
      setFeedback({
        type: 'ok',
        text:
          nextStatus === 'published'
            ? 'Članak je uspešno objavljen i dostupan na javnom Auto magazinu (/sr/blog).'
            : nextStatus === 'archived'
              ? 'Članak je bezbedno arhiviran i uklonjen sa javnog bloga.'
              : 'Objava je povučena i članak je vraćen u nacrte (Draft).',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Greška pri promeni statusa.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    setCatSaving(true);
    setFeedback(null);

    try {
      const res = await fetch('/api/admin/blog/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: catName.trim(),
          slug: catSlug.trim() || slugifySr(catName),
          description: catDesc.trim() || null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        category?: BlogCategory;
        error?: string;
      };
      if (!res.ok || !data.category) {
        throw new Error(data.error || `Greška (${res.status})`);
      }
      const savedCat = data.category;
      setCategories((prev) => {
        const exists = prev.some((c) => c.id === savedCat.id);
        const next = exists
          ? prev.map((c) => (c.id === savedCat.id ? savedCat : c))
          : [...prev, savedCat];
        return next.sort((a, b) => a.name.localeCompare(b.name));
      });
      setCatName('');
      setCatSlug('');
      setCatDesc('');
      setFeedback({
        type: 'ok',
        text: `Kategorija "${savedCat.name}" (${savedCat.slug}) je sačuvana.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error ? err.message : 'Greška pri čuvanju kategorije.',
      });
    } finally {
      setCatSaving(false);
    }
  };

  const handleUpdateCategory = async (catId: string) => {
    if (!editingCatName.trim()) return;
    setCatSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/blog/categories/${catId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editingCatName.trim(),
          slug: editingCatSlug.trim() || slugifySr(editingCatName),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        category?: BlogCategory;
        error?: string;
      };
      if (!res.ok || !data.category) {
        throw new Error(data.error || `Greška (${res.status})`);
      }
      const updatedCat = data.category;
      setCategories((prev) =>
        prev
          .map((c) => (c.id === catId ? updatedCat : c))
          .sort((a, b) => a.name.localeCompare(b.name)),
      );
      setPosts((prev) =>
        prev.map((p) => (p.categoryId === catId ? { ...p, category: updatedCat } : p)),
      );
      setEditingCatId(null);
      setFeedback({ type: 'ok', text: `Kategorija "${updatedCat.name}" je ažurirana.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Greška pri izmeni kategorije.',
      });
    } finally {
      setCatSaving(false);
    }
  };

  const handleDeleteCategory = async (catId: string) => {
    setCatSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/blog/categories/${catId}`, {
        method: 'DELETE',
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || `Greška (${res.status})`);
      setCategories((prev) => prev.filter((c) => c.id !== catId));
      setPosts((prev) =>
        prev.map((p) =>
          p.categoryId === catId ? { ...p, categoryId: null, category: null } : p,
        ),
      );
      setDeletingCatId(null);
      if (categoryFilter === catId) setCategoryFilter('all');
      setFeedback({ type: 'ok', text: 'Kategorija je obrisana (članci su sačuvani).' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Greška pri brisanju kategorije.',
      });
    } finally {
      setCatSaving(false);
    }
  };

  const handleRenameTag = async (oldTag: string) => {
    if (!nextTagName.trim()) return;
    setTagBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/blog/tags', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ oldTag, newTag: nextTagName.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        tags?: BlogTagSummary[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || `Greška (${res.status})`);
      if (data.tags) setTags(data.tags);
      setPosts((prev) =>
        prev.map((p) => ({
          ...p,
          tags: (p.tags ?? []).map((t) =>
            t.toLowerCase() === oldTag.toLowerCase() ? nextTagName.trim() : t,
          ),
        })),
      );
      setEditingTagName(null);
      setNextTagName('');
      setFeedback({ type: 'ok', text: `Tag "${oldTag}" je preimenovan.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Greška pri preimenovanju taga.',
      });
    } finally {
      setTagBusy(false);
    }
  };

  const handleDeleteTag = async (tag: string) => {
    setTagBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/blog/tags', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tag }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        tags?: BlogTagSummary[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || `Greška (${res.status})`);
      if (data.tags) setTags(data.tags);
      setPosts((prev) =>
        prev.map((p) => ({
          ...p,
          tags: (p.tags ?? []).filter((t) => t.toLowerCase() !== tag.toLowerCase()),
        })),
      );
      setFeedback({ type: 'ok', text: `Tag "${tag}" je uklonjen sa članaka.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Greška pri brisanju taga.',
      });
    } finally {
      setTagBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-3 min-[390px]:p-4 lg:p-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--accent-dark)]">
            Redakcija i objave
          </p>
          <h1
            className="mt-1 text-2xl font-extrabold text-[var(--color-text)] sm:text-3xl"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Auto magazin
          </h1>
          <p className="mt-1 text-sm text-[var(--color-text-muted)]">
            Uređivački dashboard za pisanje, zakazivanje i objavljivanje članaka (vremenska zona Europe/Belgrade)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="toggle-categories-btn"
            onClick={() =>
              setActiveToolPanel((cur) => (cur === 'categories' ? 'none' : 'categories'))
            }
            className={`inline-flex min-h-10 items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs font-bold transition ${
              activeToolPanel === 'categories'
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-dark)]'
                : 'border-[var(--color-border)] bg-white text-[var(--color-text-2)] hover:border-[var(--accent-border)]'
            }`}
          >
            <FolderPlus size={14} />
            Kategorije ({categories.length})
          </button>

          <button
            type="button"
            data-testid="toggle-tags-btn"
            onClick={() =>
              setActiveToolPanel((cur) => (cur === 'tags' ? 'none' : 'tags'))
            }
            className={`inline-flex min-h-10 items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs font-bold transition ${
              activeToolPanel === 'tags'
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-dark)]'
                : 'border-[var(--color-border)] bg-white text-[var(--color-text-2)] hover:border-[var(--accent-border)]'
            }`}
          >
            <Tag size={14} />
            Tagovi ({tags.length})
          </button>

          <Link
            href={`/${locale}/admin/blog/new`}
            data-testid="new-article-btn"
            className="btn-gold inline-flex min-h-10 items-center gap-2 rounded-2xl px-4 py-2 text-xs font-bold shadow-sm"
          >
            <Plus size={15} />
            Novi članak
          </Link>
        </div>
      </div>

      {/* Status Overview Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {(
          [
            {
              key: 'draft' as const,
              label: 'Nacrti',
              count: counts.draft,
              icon: FilePenLine,
              accent: 'border-amber-200 bg-amber-50/70 text-amber-800',
              activeBorder: 'ring-2 ring-amber-400',
              desc: 'Članci u pripremi i nacrti',
            },
            {
              key: 'scheduled' as const,
              label: 'Zakazano',
              count: counts.scheduled,
              icon: CalendarClock,
              accent: 'border-blue-200 bg-blue-50/70 text-blue-700',
              activeBorder: 'ring-2 ring-blue-400',
              desc: 'Čekaju termin objave (Europe/Belgrade)',
            },
            {
              key: 'published' as const,
              label: 'Objavljeno',
              count: counts.published,
              icon: CheckCircle2,
              accent: 'border-emerald-200 bg-emerald-50/70 text-emerald-700',
              activeBorder: 'ring-2 ring-emerald-400',
              desc: 'Vidljivo na javnom Auto magazinu',
            },
          ] as const
        ).map((card) => {
          const isSelected = statusFilter === card.key;
          return (
            <button
              key={card.key}
              type="button"
              data-testid={`status-card-${card.key}`}
              onClick={() => {
                setStatusFilter((prev) => (prev === card.key ? 'all' : card.key));
                setPage(1);
              }}
              className={`flex items-center justify-between gap-3 rounded-3xl border bg-white p-4 text-left shadow-xs transition hover:border-[var(--accent-border)] ${
                isSelected ? card.activeBorder : 'border-[var(--color-border)]'
              }`}
            >
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--color-text-muted)]">
                  {card.label}
                </p>
                <p className="mt-1 text-2xl font-black text-[var(--color-text)]">
                  {card.count}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--color-text-muted)]">
                  {card.desc}
                </p>
              </div>
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border ${card.accent}`}
              >
                <card.icon size={20} />
              </div>
            </button>
          );
        })}
      </div>

      {/* Recently Edited Articles */}
      {recentlyEdited.length > 0 && (
        <section
          data-testid="recently-edited-section"
          className="rounded-3xl border border-[var(--color-border)] bg-white p-4 shadow-xs sm:p-5"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.14em] text-[var(--color-text)]">
              <Clock size={14} className="text-[var(--accent-dark)]" />
              Nedavno uređivani članci
            </h2>
            <span className="text-[11px] text-[var(--color-text-muted)]">
              Brzi nastavak rada
            </span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {recentlyEdited.map((post) => {
              const edStatus = getEditorialStatus(post);
              const badge = EDITORIAL_STATUS_BADGE[edStatus];
              return (
                <Link
                  key={post.id}
                  href={`/${locale}/admin/blog/${post.id}/edit`}
                  className="group flex flex-col justify-between rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-2)]/45 p-3.5 transition hover:border-[var(--accent-border)] hover:bg-white"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                      {post.hasWorkingDraft && (
                        <span className="rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-700">
                          Radna verzija
                        </span>
                      )}
                    </div>
                    <p className="line-clamp-2 text-xs font-bold leading-snug text-[var(--color-text)] group-hover:text-[var(--accent-dark)]">
                      {post.title}
                    </p>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2 text-[10px] text-[var(--color-text-muted)]">
                    <span className="truncate">{post.authorName}</span>
                    <span className="shrink-0">{formatBelgradeDateTime(post.updatedAt)}</span>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-semibold ${
            feedback.type === 'ok'
              ? 'border-green-200 bg-green-50 text-green-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === 'ok' ? (
              <CheckCircle2 size={15} />
            ) : (
              <AlertCircle size={15} />
            )}
            {feedback.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs underline"
          >
            Zatvori
          </button>
        </div>
      )}

      {/* Category Management Panel */}
      {activeToolPanel === 'categories' && (
        <div className="rounded-3xl border border-[var(--color-border)] bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--color-text)]">
              Upravljanje kategorijama bloga
            </h2>
            <button
              type="button"
              onClick={() => setActiveToolPanel('none')}
              className="text-xs font-bold text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
            >
              Zatvori
            </button>
          </div>

          <form
            onSubmit={handleSaveCategory}
            className="mb-4 grid gap-3 sm:grid-cols-4"
          >
            <input
              type="text"
              required
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="Naziv kategorije (npr. Vodiči za kupovinu)"
              className="input-premium rounded-2xl px-3 py-2.5 text-xs"
            />
            <input
              type="text"
              value={catSlug}
              onChange={(e) => setCatSlug(slugifySr(e.target.value))}
              placeholder={
                catName ? `Slug: ${slugifySr(catName)}` : 'Slug (automatski iz naziva)'
              }
              className="input-premium rounded-2xl px-3 py-2.5 text-xs"
            />
            <input
              type="text"
              value={catDesc}
              onChange={(e) => setCatDesc(e.target.value)}
              placeholder="Kratak opis kategorije (opciono)"
              className="input-premium rounded-2xl px-3 py-2.5 text-xs"
            />
            <button
              type="submit"
              disabled={catSaving || !catName.trim()}
              className="rounded-2xl bg-[#11100E] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-black/85 disabled:opacity-50"
            >
              {catSaving ? 'Čuvanje...' : 'Dodaj kategoriju'}
            </button>
          </form>

          {categories.length === 0 ? (
            <p className="text-xs text-[var(--color-text-muted)]">
              Još nema kreiranih kategorija.
            </p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-2)]/50 p-3 text-xs"
                >
                  {editingCatId === cat.id ? (
                    <div className="flex flex-1 flex-wrap items-center gap-1.5">
                      <input
                        type="text"
                        value={editingCatName}
                        onChange={(e) => setEditingCatName(e.target.value)}
                        className="input-premium min-w-[110px] flex-1 rounded-xl px-2.5 py-1 text-xs"
                      />
                      <input
                        type="text"
                        value={editingCatSlug}
                        onChange={(e) => setEditingCatSlug(slugifySr(e.target.value))}
                        className="input-premium min-w-[90px] flex-1 rounded-xl px-2.5 py-1 text-xs"
                      />
                      <button
                        type="button"
                        disabled={catSaving}
                        onClick={() => handleUpdateCategory(cat.id)}
                        className="rounded-lg bg-[#11100E] p-1.5 text-white"
                        title="Sačuvaj"
                      >
                        <Check size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingCatId(null)}
                        className="rounded-lg border border-[var(--color-border)] bg-white p-1.5 text-[var(--color-text-muted)]"
                        title="Otkaži"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="min-w-0">
                        <div className="truncate font-bold text-[var(--color-text)]">
                          {cat.name}
                        </div>
                        <div className="truncate text-[11px] text-[var(--color-text-muted)]">
                          /{cat.slug}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {deletingCatId === cat.id ? (
                          <>
                            <button
                              type="button"
                              disabled={catSaving}
                              onClick={() => handleDeleteCategory(cat.id)}
                              className="rounded-lg bg-red-600 px-2 py-1 text-[10px] font-bold text-white"
                            >
                              Obriši
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingCatId(null)}
                              className="px-1.5 py-1 text-[10px] font-semibold text-gray-600"
                            >
                              Ne
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCatId(cat.id);
                                setEditingCatName(cat.name);
                                setEditingCatSlug(cat.slug);
                              }}
                              className="rounded-lg p-1.5 text-[var(--color-text-muted)] hover:bg-white hover:text-[var(--color-text)]"
                              title="Izmeni kategoriju"
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingCatId(cat.id)}
                              className="rounded-lg p-1.5 text-[var(--color-text-muted)] hover:bg-red-50 hover:text-red-600"
                              title="Obriši kategoriju"
                            >
                              <Trash2 size={12} />
                            </button>
                          </>
                        )}
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tag Management Panel */}
      {activeToolPanel === 'tags' && (
        <div className="rounded-3xl border border-[var(--color-border)] bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--color-text)]">
                Upravljanje tagovima
              </h2>
              <p className="text-xs text-[var(--color-text-muted)]">
                Preimenovanje ili uklanjanje postojećih tagova na člancima. Nove tagove dodajete direktno u editoru članka.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveToolPanel('none')}
              className="text-xs font-bold text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
            >
              Zatvori
            </button>
          </div>

          {tags.length === 0 ? (
            <p className="text-xs text-[var(--color-text-muted)]">
              Još nema dodatih tagova na člancima.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {tags.map((tag) => (
                <div
                  key={tag.name}
                  className="inline-flex items-center gap-2 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-2)]/60 px-3 py-1.5 text-xs"
                >
                  {editingTagName === tag.name ? (
                    <>
                      <input
                        type="text"
                        value={nextTagName}
                        onChange={(e) => setNextTagName(e.target.value)}
                        className="input-premium w-32 rounded-lg px-2 py-1 text-xs"
                      />
                      <button
                        type="button"
                        disabled={tagBusy}
                        onClick={() => handleRenameTag(tag.name)}
                        className="rounded-lg bg-[#11100E] p-1 text-white"
                      >
                        <Check size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingTagName(null)}
                        className="p-1 text-gray-500"
                      >
                        <X size={12} />
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="font-bold text-[var(--color-text)]">
                        #{tag.name}
                      </span>
                      <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-bold text-[var(--color-text-muted)]">
                        {tag.count}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTagName(tag.name);
                          setNextTagName(tag.name);
                        }}
                        className="text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
                        title="Preimenuj tag"
                      >
                        <Pencil size={11} />
                      </button>
                      <button
                        type="button"
                        disabled={tagBusy}
                        onClick={() => handleDeleteTag(tag.name)}
                        className="text-[var(--color-text-muted)] hover:text-red-600"
                        title="Ukloni tag sa svih članaka"
                      >
                        <Trash2 size={11} />
                      </button>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Filters & Search Bar */}
      <div className="space-y-3 rounded-3xl border border-[var(--color-border)] bg-white p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search
              size={15}
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--color-text-muted)]"
            />
            <input
              type="text"
              data-testid="blog-search-input"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Pretraži po naslovu, slugu ili opisu..."
              className="input-premium w-full rounded-2xl py-2.5 pr-3 pl-9 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              data-testid="blog-category-filter"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="input-premium rounded-xl px-3 py-2 text-xs"
              aria-label="Filter po kategoriji"
            >
              <option value="all">Sve kategorije</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>

            <select
              data-testid="blog-author-filter"
              value={authorFilter}
              onChange={(e) => {
                setAuthorFilter(e.target.value);
                setPage(1);
              }}
              className="input-premium rounded-xl px-3 py-2 text-xs"
              aria-label="Filter po autoru"
            >
              <option value="all">Svi autori</option>
              {distinctAuthors.map((author) => (
                <option key={author} value={author}>
                  {author}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--color-border)] pt-3">
          {(
            [
              { key: 'all', label: `Svi (${counts.all})` },
              { key: 'draft', label: `Nacrti (${counts.draft})` },
              { key: 'scheduled', label: `Zakazano (${counts.scheduled})` },
              { key: 'published', label: `Objavljeno (${counts.published})` },
              { key: 'archived', label: `Arhivirano (${counts.archived})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              data-testid={`status-filter-${tab.key}`}
              onClick={() => {
                setStatusFilter(tab.key);
                setPage(1);
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                statusFilter === tab.key
                  ? 'bg-[#11100E] text-white'
                  : 'border border-[var(--color-border)] bg-white text-[var(--color-text-2)] hover:bg-[var(--color-surface-2)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Mobile Cards */}
      <div className="grid gap-3 md:hidden">
        {paginated.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-3xl border border-[var(--color-border)] bg-white py-12 text-center">
            <FileText size={26} className="text-[var(--color-text-muted)]" />
            <p className="text-sm font-bold text-[var(--color-text)]">
              Nema pronađenih blog članaka
            </p>
            <p className="text-xs text-[var(--color-text-muted)]">
              Kreirajte novi članak ili promenite filtere pretrage.
            </p>
          </div>
        ) : (
          paginated.map((post) => {
            const edStatus = getEditorialStatus(post);
            const badge = EDITORIAL_STATUS_BADGE[edStatus];
            const isBusy = busyId === post.id;
            return (
              <article
                key={post.id}
                className="space-y-3 rounded-3xl border border-[var(--color-border)] bg-white p-4 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold leading-snug text-[var(--color-text)]">
                      {post.title}
                    </h3>
                    <p className="mt-0.5 truncate text-[11px] text-[var(--color-text-muted)]">
                      /sr/blog/{post.slug}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${badge.cls}`}
                  >
                    {badge.label}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--color-text-muted)]">
                  <span className="inline-flex items-center gap-1">
                    <User size={11} />
                    {post.authorName}
                  </span>
                  {post.category && <span>{post.category.name}</span>}
                  {post.hasWorkingDraft && (
                    <span className="rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-700">
                      Radna verzija
                    </span>
                  )}
                </div>

                {edStatus === 'scheduled' && post.publishedAt && (
                  <p className="text-[11px] font-semibold text-blue-700">
                    Zakazano za: {formatBelgradeDateTime(post.publishedAt, { includeTimeZoneLabel: true })}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2 border-t border-[var(--color-border)] pt-3">
                  <Link
                    href={`/${locale}/admin/blog/${post.id}/edit`}
                    className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--color-border)] bg-white text-xs font-bold text-[var(--color-text)]"
                  >
                    <Edit2 size={13} />
                    Uredi
                  </Link>
                  <Link
                    href={`/${locale}/admin/blog/${post.id}/preview`}
                    className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--color-border)] bg-white text-xs font-semibold text-[var(--color-text-2)]"
                  >
                    <Eye size={13} />
                    Pregled
                  </Link>
                  {edStatus === 'draft' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmAction({ post, type: 'publish' })}
                      className="col-span-2 inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-green-200 bg-green-50 text-xs font-bold text-green-700"
                    >
                      <CheckCircle2 size={13} />
                      Objavi odmah
                    </button>
                  )}
                  {(edStatus === 'published' || edStatus === 'scheduled') && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmAction({ post, type: 'unpublish' })}
                      className="col-span-2 inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 text-xs font-bold text-amber-800"
                    >
                      <RotateCcw size={13} />
                      Povuci objavu
                    </button>
                  )}
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Desktop Article Table */}
      <div className="hidden overflow-hidden rounded-3xl border border-[var(--color-border)] bg-white md:block">
        {paginated.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-14 text-center">
            <FileText size={28} className="text-[var(--color-text-muted)]" />
            <p className="text-sm font-bold text-[var(--color-text)]">
              Nema pronađenih blog članaka
            </p>
            <p className="text-xs text-[var(--color-text-muted)]">
              Kreirajte novi članak ili promenite filtere pretrage.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface-2)]/50 text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                  <th className="px-4 py-3.5">Članak</th>
                  <th className="px-4 py-3.5">Kategorija & Autor</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5">Izmenjeno (BG)</th>
                  <th className="px-4 py-3.5 text-right">Akcije</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {paginated.map((post) => {
                  const edStatus = getEditorialStatus(post);
                  const badge = EDITORIAL_STATUS_BADGE[edStatus];
                  const isBusy = busyId === post.id;
                  const trackingId = getBlogTrackingId(post);

                  return (
                    <tr key={post.id} className="hover:bg-black/[0.015]">
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {trackingId && (
                            <span
                              className="inline-flex shrink-0 items-center rounded-md border border-stone-200 bg-stone-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-stone-700"
                              title={`Interni identifikator: ${trackingId}`}
                            >
                              {trackingId}
                            </span>
                          )}
                          <Link
                            href={`/${locale}/admin/blog/${post.id}/edit`}
                            className="font-bold text-[var(--color-text)] hover:text-[var(--accent-dark)]"
                          >
                            {post.title}
                          </Link>
                          {post.hasWorkingDraft && (
                            <span className="rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-700">
                              Radna verzija
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--color-text-muted)]">
                          <span>/sr/blog/{post.slug}</span>
                          {post.noindex && (
                            <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                              noindex
                            </span>
                          )}
                          {Array.isArray(post.tags) && post.tags.length > 0 && (
                            <span className="text-[11px] text-[var(--color-text-muted)]">
                              • {post.tags.slice(0, 3).map((t) => `#${t}`).join(' ')}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        <div className="font-semibold text-[var(--color-text-2)]">
                          {post.category?.name ?? 'Bez kategorije'}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[var(--color-text-muted)]">
                          {post.authorName}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                        {edStatus === 'scheduled' && post.publishedAt && (
                          <div className="mt-1 text-[10px] font-semibold text-blue-700">
                            {formatBelgradeDateTime(post.publishedAt)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[var(--color-text-muted)]">
                        {formatBelgradeDateTime(post.updatedAt)}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          {edStatus === 'published' && (
                            <Link
                              href={`/sr/blog/${post.slug}`}
                              target="_blank"
                              className="inline-flex items-center gap-1 rounded-xl border border-green-200 bg-green-50 px-2.5 py-1.5 text-xs font-bold text-green-700 transition hover:bg-green-100"
                              title="Otvori javni članak u novoj kartici"
                            >
                              <ExternalLink size={13} />
                              <span>Javni URL</span>
                            </Link>
                          )}

                          <Link
                            href={`/${locale}/admin/blog/${post.id}/preview`}
                            className="inline-flex items-center gap-1 rounded-xl border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-xs font-semibold text-[var(--color-text-2)] transition hover:border-[var(--accent-border)] hover:text-[var(--accent-dark)]"
                            title="Pregled članka"
                          >
                            <Eye size={13} />
                            <span>Pregled</span>
                          </Link>

                          <Link
                            href={`/${locale}/admin/blog/${post.id}/edit`}
                            className="inline-flex items-center gap-1 rounded-xl border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-xs font-semibold text-[var(--color-text-2)] transition hover:border-[var(--accent-border)] hover:text-[var(--accent-dark)]"
                            title="Uredi članak"
                          >
                            <Edit2 size={13} />
                            <span>Uredi</span>
                          </Link>

                          {edStatus === 'draft' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmAction({ post, type: 'publish' })}
                              className="inline-flex items-center gap-1 rounded-xl border border-green-200 bg-green-50 px-2.5 py-1.5 text-xs font-bold text-green-700 transition hover:bg-green-100 disabled:opacity-50"
                            >
                              <CheckCircle2 size={13} />
                              <span>Objavi</span>
                            </button>
                          )}

                          {(edStatus === 'published' || edStatus === 'scheduled') && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmAction({ post, type: 'unpublish' })}
                              className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-800 transition hover:bg-amber-100 disabled:opacity-50"
                            >
                              <RotateCcw size={13} />
                              <span>Povuci</span>
                            </button>
                          )}

                          {edStatus !== 'archived' ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmAction({ post, type: 'archive' })}
                              className="inline-flex items-center gap-1 rounded-xl border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-xs font-semibold text-[var(--color-text-muted)] transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                              title="Arhiviraj članak"
                            >
                              <Archive size={13} />
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => updatePostStatus(post.id, 'draft')}
                              className="inline-flex items-center gap-1 rounded-xl border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-xs font-semibold text-[var(--color-text-2)] transition hover:bg-[var(--color-surface-2)]"
                            >
                              <RotateCcw size={13} />
                              <span>U nacrt</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-[var(--color-border)] px-4 py-3 text-xs text-[var(--color-text-muted)]">
            <span>
              Strana {currentPage} od {totalPages} (ukupno {filtered.length})
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--color-border)] bg-white px-2.5 py-1.5 font-semibold disabled:opacity-40"
              >
                <ChevronLeft size={13} />
                Prethodna
              </button>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--color-border)] bg-white px-2.5 py-1.5 font-semibold disabled:opacity-40"
              >
                Sledeća
                <ChevronRight size={13} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Confirmation Modal for Publish / Unpublish / Archive */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-3xl border border-[var(--color-border)] bg-white p-6 shadow-2xl">
            <h3
              className="text-lg font-extrabold text-[var(--color-text)]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {confirmAction.type === 'publish'
                ? 'Potvrda objave članka'
                : confirmAction.type === 'unpublish'
                  ? 'Povlačenje objave'
                  : 'Arhiviranje članka'}
            </h3>
            <p className="mt-2 text-xs leading-5 text-[var(--color-text-muted)]">
              {confirmAction.type === 'publish'
                ? `Da li ste sigurni da želite odmah da objavite članak "${confirmAction.post.title}"? Članak će postati javno vidljiv na /sr/blog/${confirmAction.post.slug} i uključen u sitemap.`
                : confirmAction.type === 'unpublish'
                  ? `Da li ste sigurni da želite da povučete objavu za "${confirmAction.post.title}"? Članak će biti vraćen u nacrte i uklonjen sa javnog bloga i sitemapa.`
                  : `Da li ste sigurni da želite da arhivirate članak "${confirmAction.post.title}"?`}
            </p>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="rounded-xl border border-[var(--color-border)] bg-white px-4 py-2 text-xs font-bold text-[var(--color-text-2)]"
              >
                Otkaži
              </button>
              <button
                type="button"
                data-testid="list-confirm-status-btn"
                disabled={busyId === confirmAction.post.id}
                onClick={() => {
                  if (confirmAction.type === 'publish') {
                    void updatePostStatus(confirmAction.post.id, 'published', {
                      publishedAt: new Date().toISOString(),
                    });
                  } else if (confirmAction.type === 'unpublish') {
                    void updatePostStatus(confirmAction.post.id, 'draft');
                  } else {
                    void updatePostStatus(confirmAction.post.id, 'archived');
                  }
                }}
                className={`rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-50 ${
                  confirmAction.type === 'archive'
                    ? 'bg-red-600'
                    : confirmAction.type === 'unpublish'
                      ? 'bg-amber-600'
                      : 'bg-[#11100E]'
                }`}
              >
                {busyId === confirmAction.post.id
                  ? 'Obrada...'
                  : confirmAction.type === 'publish'
                    ? 'Potvrdi objavu'
                    : confirmAction.type === 'unpublish'
                      ? 'Potvrdi povlačenje'
                      : 'Potvrdi arhiviranje'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

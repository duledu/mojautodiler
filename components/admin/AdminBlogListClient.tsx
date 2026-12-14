'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  AlertCircle,
  Archive,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit2,
  ExternalLink,
  Eye,
  FileText,
  FolderPlus,
  Image as ImageIcon,
  MoreHorizontal,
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
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!openMenuId) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-row-menu]')) {
        setOpenMenuId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuId(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuId]);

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

  const hasActiveFilters =
    statusFilter !== 'all' ||
    categoryFilter !== 'all' ||
    authorFilter !== 'all' ||
    search.trim().length > 0;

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

  const renderCoverThumbnail = (
    post: BlogPostAdminSummary,
    variant: 'desktop' | 'mobile',
  ) => {
    const sizeClass = variant === 'desktop' ? 'h-10 w-16' : 'h-9 w-14';
    const hasImage = Boolean(post.featuredImage && !failedImages[post.id]);
    return (
      <Link
        href={`/${locale}/admin/blog/${post.id}/edit`}
        tabIndex={-1}
        aria-hidden="true"
        data-testid={`row-thumb-${variant}-${post.id}`}
        className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)]/75 transition hover:border-[var(--accent-border)] ${sizeClass}`}
      >
        {hasImage && post.featuredImage ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={post.featuredImage}
            alt=""
            decoding="async"
            onError={() =>
              setFailedImages((prev) =>
                prev[post.id] ? prev : { ...prev, [post.id]: true },
              )
            }
            className="h-full w-full object-cover"
          />
        ) : (
          <ImageIcon
            size={variant === 'desktop' ? 16 : 15}
            className="text-[var(--color-text-muted)]/60"
          />
        )}
      </Link>
    );
  };

  const renderRowOverflowMenu = (
    post: BlogPostAdminSummary,
    edStatus: BlogEditorialStatus,
    openUpward: boolean,
  ) => (
    <div
      role="menu"
      className={`absolute right-0 z-30 w-48 rounded-2xl border border-[var(--color-border)] bg-white p-1.5 shadow-xl ${
        openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
      }`}
    >
      {edStatus === 'published' && (
        <Link
          href={`/sr/blog/${post.slug}`}
          target="_blank"
          role="menuitem"
          onClick={() => setOpenMenuId(null)}
          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--color-text-2)] hover:bg-[var(--color-surface-2)]"
        >
          <ExternalLink size={13} />
          Otvori javni URL
        </Link>
      )}
      {edStatus === 'draft' && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setOpenMenuId(null);
            setConfirmAction({ post, type: 'publish' });
          }}
          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-bold text-green-700 hover:bg-green-50"
        >
          <CheckCircle2 size={13} />
          Objavi odmah
        </button>
      )}
      {(edStatus === 'published' || edStatus === 'scheduled') && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setOpenMenuId(null);
            setConfirmAction({ post, type: 'unpublish' });
          }}
          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-bold text-amber-800 hover:bg-amber-50"
        >
          <RotateCcw size={13} />
          Povuci objavu
        </button>
      )}
      {edStatus !== 'archived' ? (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setOpenMenuId(null);
            setConfirmAction({ post, type: 'archive' });
          }}
          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-red-600 hover:bg-red-50"
        >
          <Archive size={13} />
          Arhiviraj
        </button>
      ) : (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setOpenMenuId(null);
            void updatePostStatus(post.id, 'draft');
          }}
          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--color-text-2)] hover:bg-[var(--color-surface-2)]"
        >
          <RotateCcw size={13} />
          Vrati u nacrte
        </button>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-3 min-[390px]:p-4 lg:p-6">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1
            className="text-2xl font-extrabold text-[var(--color-text)] sm:text-[26px]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Auto magazin
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="toggle-categories-btn"
            onClick={() =>
              setActiveToolPanel((cur) => (cur === 'categories' ? 'none' : 'categories'))
            }
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              activeToolPanel === 'categories'
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-dark)]'
                : 'border-[var(--color-border)] bg-white text-[var(--color-text-muted)] hover:border-[var(--accent-border)] hover:text-[var(--color-text)]'
            }`}
          >
            <FolderPlus size={13} />
            <span>Kategorije</span>
            <span className="text-[11px] opacity-75">({categories.length})</span>
          </button>

          <button
            type="button"
            data-testid="toggle-tags-btn"
            onClick={() =>
              setActiveToolPanel((cur) => (cur === 'tags' ? 'none' : 'tags'))
            }
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              activeToolPanel === 'tags'
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-dark)]'
                : 'border-[var(--color-border)] bg-white text-[var(--color-text-muted)] hover:border-[var(--accent-border)] hover:text-[var(--color-text)]'
            }`}
          >
            <Tag size={13} />
            <span>Tagovi</span>
            <span className="text-[11px] opacity-75">({tags.length})</span>
          </button>

          <Link
            href={`/${locale}/admin/blog/new`}
            data-testid="new-article-btn"
            className="btn-gold inline-flex min-h-9 items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold shadow-xs"
          >
            <Plus size={15} />
            Novi članak
          </Link>
        </div>
      </div>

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

      {/* Unified Editorial List Surface (Status Strip + Search/Filters + Articles + Pagination) */}
      <section className="rounded-3xl border border-[var(--color-border)] bg-white shadow-xs">
        {/* Status Strip */}
        <div
          role="tablist"
          aria-label="Filter statusa članaka"
          className="flex flex-wrap items-center gap-1.5 rounded-t-3xl border-b border-[var(--color-border)] bg-[var(--color-surface-2)]/40 px-3 py-2.5 sm:px-4"
        >
          {(
            [
              { key: 'all', label: 'Svi', count: counts.all },
              { key: 'draft', label: 'Nacrti', count: counts.draft },
              { key: 'scheduled', label: 'Zakazano', count: counts.scheduled },
              { key: 'published', label: 'Objavljeno', count: counts.published },
              { key: 'archived', label: 'Arhivirano', count: counts.archived },
            ] as const
          ).map((tab) => {
            const isActive = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                data-testid={`status-filter-${tab.key}`}
                onClick={() => {
                  setStatusFilter(tab.key);
                  setPage(1);
                }}
                className={`inline-flex min-h-8 items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  isActive
                    ? 'bg-[#11100E] text-white shadow-xs ring-1 ring-[#11100E]'
                    : 'border border-transparent bg-transparent text-[var(--color-text-2)] hover:border-[var(--color-border)] hover:bg-white'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`inline-flex min-w-[20px] items-center justify-center rounded-md px-1.5 py-0.5 text-[11px] font-extrabold leading-none ${
                    isActive
                      ? 'bg-[var(--accent)] text-[#11100E]'
                      : 'bg-[var(--color-surface-2)] text-[var(--color-text-muted)]'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search & Filters Row attached directly to List */}
        <div className="flex flex-col gap-2.5 border-b border-[var(--color-border)] px-3 py-3 sm:px-4 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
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
              className="input-premium w-full rounded-xl py-2 pr-3 pl-9 text-xs"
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
              className="input-premium min-w-0 flex-1 rounded-xl px-3 py-2 text-xs sm:flex-none"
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
              className="input-premium min-w-0 flex-1 rounded-xl px-3 py-2 text-xs sm:flex-none"
              aria-label="Filter po autoru"
            >
              <option value="all">Svi autori</option>
              {distinctAuthors.map((author) => (
                <option key={author} value={author}>
                  {author}
                </option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                data-testid="blog-reset-filters-btn"
                onClick={() => {
                  setStatusFilter('all');
                  setCategoryFilter('all');
                  setAuthorFilter('all');
                  setSearch('');
                  setPage(1);
                }}
                className="inline-flex min-h-8 items-center gap-1 rounded-xl border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-xs font-semibold text-[var(--color-text-muted)] transition hover:border-[var(--accent-border)] hover:text-[var(--color-text)]"
              >
                <X size={12} />
                Resetuj
              </button>
            )}
          </div>
        </div>

        {/* Mobile Cards */}
        <div className="divide-y divide-[var(--color-border)] md:hidden">
          {paginated.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
              <FileText size={26} className="text-[var(--color-text-muted)]" />
              <p className="text-sm font-bold text-[var(--color-text)]">
                Nema pronađenih blog članaka
              </p>
              <p className="text-xs text-[var(--color-text-muted)]">
                Kreirajte novi članak ili promenite filtere pretrage.
              </p>
            </div>
          ) : (
            paginated.map((post, idx) => {
              const edStatus = getEditorialStatus(post);
              const badge = EDITORIAL_STATUS_BADGE[edStatus];
              const isBusy = busyId === post.id;
              const isMenuOpen = openMenuId === `mobile-${post.id}`;
              const openUpward = idx >= paginated.length - 2 && paginated.length > 2;
              return (
                <article
                  key={post.id}
                  data-testid="blog-mobile-card"
                  className="space-y-2.5 p-4"
                >
                  <div className="flex items-center gap-3">
                    {renderCoverThumbnail(post, 'mobile')}
                    <div className="flex min-w-0 flex-1 items-start justify-between gap-2">
                      <Link
                        href={`/${locale}/admin/blog/${post.id}/edit`}
                        className="min-w-0 flex-1 break-words text-sm font-bold leading-snug text-[var(--color-text)] hover:text-[var(--accent-dark)]"
                      >
                        {post.title}
                      </Link>
                      <span
                        className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--color-text-muted)]">
                    <span className="inline-flex items-center gap-1">
                      <User size={11} />
                      {post.authorName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{post.category?.name ?? 'Bez kategorije'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatBelgradeDateTime(post.updatedAt)}</span>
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

                  <div className="flex items-center gap-2 pt-1">
                    <Link
                      href={`/${locale}/admin/blog/${post.id}/edit`}
                      data-testid={`mobile-row-edit-${post.id}`}
                      className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#11100E] bg-[#11100E] px-3 py-1.5 text-xs font-bold text-white"
                    >
                      <Edit2 size={13} />
                      Uredi
                    </Link>
                    <Link
                      href={`/${locale}/admin/blog/${post.id}/preview`}
                      data-testid={`mobile-row-preview-${post.id}`}
                      className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-text-2)]"
                    >
                      <Eye size={13} />
                      Pregled
                    </Link>

                    <div className="relative" data-row-menu>
                      <button
                        type="button"
                        aria-label={`Dodatne akcije za ${post.title}`}
                        aria-expanded={isMenuOpen}
                        data-testid={`mobile-row-more-${post.id}`}
                        disabled={isBusy}
                        onClick={() =>
                          setOpenMenuId((cur) =>
                            cur === `mobile-${post.id}` ? null : `mobile-${post.id}`,
                          )
                        }
                        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--color-border)] bg-white text-[var(--color-text-2)] hover:border-[var(--accent-border)] disabled:opacity-50"
                      >
                        <MoreHorizontal size={16} />
                      </button>

                      {isMenuOpen && renderRowOverflowMenu(post, edStatus, openUpward)}
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>

        {/* Desktop Article Table */}
        <div className="hidden md:block">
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
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface-2)]/35 text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                  <th className="px-4 py-3">Članak</th>
                  <th className="w-36 px-4 py-3">Status</th>
                  <th className="w-56 px-4 py-3 text-right">Akcije</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {paginated.map((post, idx) => {
                  const edStatus = getEditorialStatus(post);
                  const badge = EDITORIAL_STATUS_BADGE[edStatus];
                  const isBusy = busyId === post.id;
                  const trackingId = getBlogTrackingId(post);
                  const isMenuOpen = openMenuId === `desktop-${post.id}`;
                  const openUpward = idx >= paginated.length - 2 && paginated.length > 2;

                  return (
                    <tr key={post.id} className="transition hover:bg-black/[0.015]">
                      <td className="px-4 py-3.5 align-middle">
                        <div className="flex items-center gap-3">
                          {renderCoverThumbnail(post, 'desktop')}
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                href={`/${locale}/admin/blog/${post.id}/edit`}
                                className="min-w-0 break-words text-sm font-bold leading-snug text-[var(--color-text)] transition hover:text-[var(--accent-dark)]"
                              >
                                {post.title}
                              </Link>
                              {post.hasWorkingDraft && (
                                <span className="shrink-0 rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-700">
                                  Radna verzija
                                </span>
                              )}
                              {post.noindex && (
                                <span className="shrink-0 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                  noindex
                                </span>
                              )}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--color-text-muted)]">
                              <span>{post.authorName}</span>
                              <span aria-hidden="true">·</span>
                              <span>{post.category?.name ?? 'Bez kategorije'}</span>
                              <span aria-hidden="true">·</span>
                              <span>Izmenjeno {formatBelgradeDateTime(post.updatedAt)}</span>
                              {trackingId && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span
                                    className="font-mono text-[11px] font-semibold text-stone-600"
                                    title={`Interni identifikator: ${trackingId}`}
                                  >
                                    {trackingId}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                        {edStatus === 'scheduled' && post.publishedAt && (
                          <div className="mt-1 text-[11px] font-semibold text-blue-700">
                            {formatBelgradeDateTime(post.publishedAt)}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <Link
                            href={`/${locale}/admin/blog/${post.id}/edit`}
                            data-testid={`row-edit-${post.id}`}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs font-bold text-[var(--color-text)] transition hover:border-[var(--accent-border)] hover:text-[var(--accent-dark)]"
                            title="Uredi članak"
                          >
                            <Edit2 size={13} />
                            <span>Uredi</span>
                          </Link>

                          <Link
                            href={`/${locale}/admin/blog/${post.id}/preview`}
                            data-testid={`row-preview-${post.id}`}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-text-2)] transition hover:border-[var(--accent-border)] hover:text-[var(--accent-dark)]"
                            title="Pregled članka"
                          >
                            <Eye size={13} />
                            <span>Pregled</span>
                          </Link>

                          <div className="relative" data-row-menu>
                            <button
                              type="button"
                              aria-label={`Dodatne akcije za ${post.title}`}
                              aria-expanded={isMenuOpen}
                              data-testid={`row-more-${post.id}`}
                              disabled={isBusy}
                              onClick={() =>
                                setOpenMenuId((cur) =>
                                  cur === `desktop-${post.id}` ? null : `desktop-${post.id}`,
                                )
                              }
                              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--color-border)] bg-white text-[var(--color-text-muted)] transition hover:border-[var(--accent-border)] hover:text-[var(--color-text)] disabled:opacity-50"
                              title="Još opcija"
                            >
                              <MoreHorizontal size={15} />
                            </button>

                            {isMenuOpen && renderRowOverflowMenu(post, edStatus, openUpward)}
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination Footer */}
        {totalPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-border)] px-4 py-3 text-xs text-[var(--color-text-muted)]">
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
      </section>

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

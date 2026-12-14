'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  CalendarClock,
  Car,
  CheckCircle2,
  ExternalLink,
  Eye,
  FileText,
  History,
  Image as ImageIcon,
  Layers,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RotateCcw,
  Save,
  Send,
  Settings2,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import BlogRichTextEditor from '@/components/admin/BlogRichTextEditor';
import BlogPreviewModal, { type PreviewArticleSnapshot } from '@/components/admin/BlogPreviewModal';
import BlogRevisionsDrawer from '@/components/admin/BlogRevisionsDrawer';
import { slugifySr } from '@/lib/utils';
import { computeBlogWordCount, estimateBlogReadingTimeMinutes } from '@/lib/seo/blog-seo';
import {
  belgradeInputValueToUtcIso,
  formatBelgradeDateTime,
  utcIsoToBelgradeInputValue,
} from '@/lib/blog-timezone';
import type {
  BlogCategory,
  BlogContentDocument,
  BlogEditorialStatus,
  BlogPostAdminDetail,
  BlogPostStatus,
  BlogSaveMode,
  BlogTagSummary,
} from '@/types/blog';
import type { Vehicle } from '@/types/vehicle';

interface Props {
  readonly mode: 'new' | 'edit';
  readonly post?: BlogPostAdminDetail;
  readonly initialCategories: BlogCategory[];
  readonly initialTags?: BlogTagSummary[];
  readonly availableVehicles: Vehicle[];
  readonly canLinkVehicles?: boolean;
}

const DEFAULT_EMPTY_DOCUMENT: BlogContentDocument = {
  version: 1,
  blocks: [
    {
      type: 'paragraph',
      children: [{ type: 'text', text: '' }],
    },
  ],
};

function computeClientEditorialStatus(
  status: BlogPostStatus,
  publishedAt: string | null,
): BlogEditorialStatus {
  if (status === 'archived') return 'archived';
  if (status === 'draft') return 'draft';
  if (publishedAt) {
    const dt = new Date(publishedAt);
    if (!Number.isNaN(dt.getTime()) && dt.getTime() > Date.now()) {
      return 'scheduled';
    }
  }
  return 'published';
}

function getDefaultBelgradeScheduleValue(): string {
  const nextHour = new Date(Date.now() + 60 * 60 * 1000);
  nextHour.setMinutes(0, 0, 0);
  return utcIsoToBelgradeInputValue(nextHour);
}

export default function BlogFormClient({
  post,
  initialCategories,
  initialTags = [],
  availableVehicles,
  canLinkVehicles = false,
}: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const locale = (pathname.split('/')[1] || 'sr') as 'sr';

  // Active post identity (new posts get an ID on first save/autosave without leaving page)
  const [currentPostId, setCurrentPostId] = useState<string | null>(post?.id ?? null);
  const [livePost, setLivePost] = useState<BlogPostAdminDetail | null>(post ?? null);

  // If a live published post has a saved workingDraft, load it into the editor for continued editing
  const initialSource = post?.workingDraft ?? post;

  const [categories, setCategories] = useState<BlogCategory[]>(initialCategories);
  const [allKnownTags, setAllKnownTags] = useState<string[]>(
    initialTags.map((t) => t.name),
  );

  // Form fields
  const [title, setTitle] = useState(initialSource?.title ?? '');
  const [slug, setSlug] = useState(initialSource?.slug ?? '');
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(Boolean(post));
  const [excerpt, setExcerpt] = useState(initialSource?.excerpt ?? '');
  const [content, setContent] = useState<BlogContentDocument>(
    initialSource?.content && initialSource.content.blocks.length > 0
      ? initialSource.content
      : DEFAULT_EMPTY_DOCUMENT,
  );
  const [editorSyncKey, setEditorSyncKey] = useState(0);

  const [categoryId, setCategoryId] = useState<string>(initialSource?.categoryId ?? '');
  const [tags, setTags] = useState<string[]>(initialSource?.tags ?? []);
  const [tagInput, setTagInput] = useState('');
  const [authorName, setAuthorName] = useState(
    initialSource?.authorName ?? 'Moj Auto Diler',
  );
  const [status, setStatus] = useState<BlogPostStatus>(post?.status ?? 'draft');
  const [publishedAt, setPublishedAt] = useState<string | null>(post?.publishedAt ?? null);
  const [hasWorkingDraft, setHasWorkingDraft] = useState<boolean>(
    Boolean(post?.hasWorkingDraft),
  );
  const [workingDraftUpdatedAt, setWorkingDraftUpdatedAt] = useState<string | null>(
    post?.workingDraftUpdatedAt ?? null,
  );

  // Featured image & OG image
  const [featuredImage, setFeaturedImage] = useState<string>(
    initialSource?.featuredImage ?? '',
  );
  const [featuredImageAlt, setFeaturedImageAlt] = useState<string>(
    initialSource?.featuredImageAlt ?? '',
  );
  const [featuredImageR2Key, setFeaturedImageR2Key] = useState<string | null>(
    initialSource?.featuredImageR2Key ?? null,
  );
  const [uploadingFeatured, setUploadingFeatured] = useState(false);
  const featuredInputRef = useRef<HTMLInputElement | null>(null);

  const [ogImage, setOgImage] = useState(initialSource?.ogImage ?? '');
  const [uploadingOg, setUploadingOg] = useState(false);
  const ogInputRef = useRef<HTMLInputElement | null>(null);

  // SEO fields
  const [seoTitle, setSeoTitle] = useState(initialSource?.seoTitle ?? '');
  const [metaDescription, setMetaDescription] = useState(
    initialSource?.metaDescription ?? '',
  );
  const [canonicalUrl, setCanonicalUrl] = useState(initialSource?.canonicalUrl ?? '');
  const [noindex, setNoindex] = useState<boolean>(initialSource?.noindex ?? false);
  const [noindexManuallyToggled, setNoindexManuallyToggled] = useState(false);

  // Related vehicles (ADMIN/MANAGER only)
  const [relatedVehicleIds, setRelatedVehicleIds] = useState<string[]>(
    post?.relatedVehicleIds ?? [],
  );
  const [relatedBrand, setRelatedBrand] = useState(post?.relatedBrand ?? '');
  const [relatedModel, setRelatedModel] = useState(post?.relatedModel ?? '');
  const [vehicleSearch, setVehicleSearch] = useState('');

  // Quick category creation
  const [newCategoryName, setNewCategoryName] = useState('');
  const [creatingCategory, setCreatingCategory] = useState(false);

  // Editorial UI states
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [revisionsOpen, setRevisionsOpen] = useState(false);
  const [publishModalMode, setPublishModalMode] = useState<
    null | 'publish_or_schedule' | 'publish_draft' | 'unpublish' | 'archive'
  >(null);
  const [publishTiming, setPublishTiming] = useState<'now' | 'schedule'>('now');
  const [scheduleInput, setScheduleInput] = useState<string>(() =>
    post?.publishedAt && new Date(post.publishedAt).getTime() > Date.now()
      ? utcIsoToBelgradeInputValue(post.publishedAt)
      : getDefaultBelgradeScheduleValue(),
  );

  // Save & Autosave states
  const [isDirty, setIsDirty] = useState(false);
  const [saveState, setSaveState] = useState<
    'idle' | 'dirty' | 'saving' | 'autosaving' | 'saved' | 'autosaved' | 'error'
  >('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(
    post?.workingDraftUpdatedAt ?? post?.updatedAt ?? null,
  );
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [editorValidationError, setEditorValidationError] = useState<string | null>(null);

  const editorialStatus = computeClientEditorialStatus(status, publishedAt);
  const isCurrentlyLive = editorialStatus === 'published';

  const wordCount = computeBlogWordCount(content);
  const readingMinutes = estimateBlogReadingTimeMinutes(content);

  // Protect against accidental loss of unsaved changes
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!isDirty) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const markDirty = () => {
    setIsDirty(true);
    setSaveState('dirty');
    setSaveSuccess(null);
  };

  const applyPostSnapshotToEditor = useCallback(
    (detail: BlogPostAdminDetail, preferWorkingDraft: boolean) => {
      const src = preferWorkingDraft && detail.workingDraft ? detail.workingDraft : detail;
      setLivePost(detail);
      setCurrentPostId(detail.id);
      setStatus(detail.status);
      setPublishedAt(detail.publishedAt);
      setHasWorkingDraft(Boolean(detail.hasWorkingDraft));
      setWorkingDraftUpdatedAt(detail.workingDraftUpdatedAt ?? null);

      setTitle(src.title);
      setSlug(src.slug);
      setSlugManuallyEdited(true);
      setExcerpt(src.excerpt);
      setContent(
        src.content && src.content.blocks.length > 0
          ? src.content
          : DEFAULT_EMPTY_DOCUMENT,
      );
      setEditorSyncKey((k) => k + 1);
      setCategoryId(src.categoryId ?? '');
      setTags(src.tags ?? []);
      setAuthorName(src.authorName ?? 'Moj Auto Diler');
      setFeaturedImage(src.featuredImage ?? '');
      setFeaturedImageAlt(src.featuredImageAlt ?? '');
      setFeaturedImageR2Key(src.featuredImageR2Key ?? null);
      setSeoTitle(src.seoTitle ?? '');
      setMetaDescription(src.metaDescription ?? '');
      setOgImage(src.ogImage ?? '');
      setCanonicalUrl(src.canonicalUrl ?? '');
      setNoindex(src.noindex);
      setNoindexManuallyToggled(false);
      setRelatedVehicleIds(detail.relatedVehicleIds ?? []);
      setRelatedBrand(detail.relatedBrand ?? '');
      setRelatedModel(detail.relatedModel ?? '');
      setIsDirty(false);
    },
    [],
  );

  const handleTitleChange = (val: string) => {
    setTitle(val);
    if (!slugManuallyEdited && status !== 'published') {
      setSlug(slugifySr(val));
    }
    markDirty();
  };

  const handleSlugChange = (val: string) => {
    setSlugManuallyEdited(true);
    setSlug(slugifySr(val));
    markDirty();
  };

  const addTag = (raw: string) => {
    const clean = raw.trim();
    if (!clean) return;
    if (!tags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setTags((prev) => [...prev, clean]);
      if (!allKnownTags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
        setAllKnownTags((prev) => [...prev, clean]);
      }
      markDirty();
    }
    setTagInput('');
  };

  const removeTag = (target: string) => {
    setTags((prev) => prev.filter((t) => t !== target));
    markDirty();
  };

  const uploadBlogImage = async (
    file: File,
    onDone: (publicUrl: string, key: string | null) => void,
    setBusy: (b: boolean) => void,
  ) => {
    setBusy(true);
    setSaveError(null);
    try {
      const presignRes = await fetch('/api/admin/upload/presign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: file.name,
          contentType: file.type,
          size: file.size,
          scope: 'blog',
          postId: currentPostId || undefined,
          kind: 'image',
        }),
      });

      const presignData = (await presignRes.json().catch(() => ({}))) as {
        uploadUrl?: string;
        publicUrl?: string;
        key?: string;
        error?: string;
      };

      if (!presignRes.ok || !presignData.uploadUrl || !presignData.publicUrl) {
        throw new Error(
          presignData.error || `Greška pri pripremi otpremanja (${presignRes.status}).`,
        );
      }

      const putRes = await fetch(presignData.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      });

      if (!putRes.ok) {
        throw new Error(`Otpremanje slike na R2 nije uspelo (${putRes.status}).`);
      }

      onDone(presignData.publicUrl, presignData.key ?? null);
      markDirty();
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Greška pri otpremanju slike.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleFeaturedUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await uploadBlogImage(
      file,
      (publicUrl, key) => {
        setFeaturedImage(publicUrl);
        setFeaturedImageR2Key(key);
        if (!featuredImageAlt.trim() && title.trim()) {
          setFeaturedImageAlt(title.trim());
        }
      },
      setUploadingFeatured,
    );
  };

  const handleOgUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await uploadBlogImage(
      file,
      (publicUrl) => {
        setOgImage(publicUrl);
      },
      setUploadingOg,
    );
  };

  const handleCreateQuickCategory = async () => {
    if (!newCategoryName.trim()) return;
    setCreatingCategory(true);
    setSaveError(null);

    try {
      const res = await fetch('/api/admin/blog/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newCategoryName.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        category?: BlogCategory;
        error?: string;
      };
      if (!res.ok || !data.category) {
        throw new Error(data.error || 'Greška pri kreiranju kategorije.');
      }
      const created = data.category;
      setCategories((prev) =>
        [...prev.filter((c) => c.id !== created.id), created].sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
      );
      setCategoryId(created.id);
      setNewCategoryName('');
      markDirty();
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Greška pri kreiranju kategorije.',
      );
    } finally {
      setCreatingCategory(false);
    }
  };

  const performSave = useCallback(
    async (options: {
      targetStatus?: BlogPostStatus;
      targetPublishedAt?: string | null;
      saveMode: BlogSaveMode;
      isAutosave?: boolean;
    }): Promise<boolean> => {
      const { targetStatus = status, targetPublishedAt, saveMode, isAutosave = false } = options;

      if (!isAutosave) {
        setSaveError(null);
        setSaveSuccess(null);
      }

      if (!title.trim()) {
        if (!isAutosave) setSaveError('Naslov članka je obavezan.');
        return false;
      }

      const effectiveSlug = slug.trim() || slugifySr(title);
      if (!effectiveSlug) {
        if (!isAutosave) setSaveError('URL slug nije validan.');
        return false;
      }

      if (!isAutosave && !excerpt.trim()) {
        setSaveError('Kratak opis (uvod) članka je obavezan.');
        return false;
      }

      if (!isAutosave && featuredImage.trim() && !featuredImageAlt.trim()) {
        setSaveError('Alt tekst je obavezan kada je postavljena naslovna slika.');
        setSidebarOpen(true);
        return false;
      }

      if (editorValidationError) {
        if (!isAutosave) setSaveError(editorValidationError);
        return false;
      }

      setSaveState(isAutosave ? 'autosaving' : 'saving');

      try {
        const isTransitioningToPublished =
          targetStatus === 'published' && status !== 'published';
        const isTransitioningOutOfPublished =
          targetStatus !== 'published' && status === 'published';
        const effectiveNoindex = noindexManuallyToggled
          ? noindex
          : isTransitioningToPublished
            ? false
            : isTransitioningOutOfPublished
              ? true
              : noindex;

        const payload: Record<string, unknown> = {
          title: title.trim(),
          slug: effectiveSlug,
          excerpt: excerpt.trim(),
          content,
          featuredImage: featuredImage.trim() || null,
          featuredImageAlt: featuredImageAlt.trim() || null,
          featuredImageR2Key: featuredImage.trim() ? featuredImageR2Key : null,
          seoTitle: seoTitle.trim() || null,
          metaDescription: metaDescription.trim() || null,
          ogImage: ogImage.trim() || null,
          canonicalUrl: canonicalUrl.trim() || null,
          noindex: effectiveNoindex,
          authorName: authorName.trim() || 'Moj Auto Diler',
          categoryId: categoryId || null,
          tags,
          status: targetStatus,
          ...(targetPublishedAt !== undefined ? { publishedAt: targetPublishedAt } : {}),
          saveMode,
          ...(canLinkVehicles
            ? {
                relatedBrand: relatedBrand.trim() || null,
                relatedModel: relatedModel.trim() || null,
                relatedVehicleIds,
              }
            : {}),
        };

        const url = currentPostId
          ? `/api/admin/blog/${currentPostId}`
          : '/api/admin/blog';
        const method = currentPostId ? 'PUT' : 'POST';

        const res = await fetch(url, {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        const data = (await res.json().catch(() => ({}))) as {
          success?: boolean;
          post?: BlogPostAdminDetail;
          error?: string;
        };

        if (!res.ok || !data.post) {
          setSaveState('error');
          setSaveError(data.error || `Greška pri čuvanju (${res.status}).`);
          return false;
        }

        const savedPost = data.post;
        const wasNew = !currentPostId;

        setCurrentPostId(savedPost.id);
        setLivePost(savedPost);
        setStatus(savedPost.status);
        setPublishedAt(savedPost.publishedAt);
        setHasWorkingDraft(Boolean(savedPost.hasWorkingDraft));
        setWorkingDraftUpdatedAt(savedPost.workingDraftUpdatedAt ?? null);
        setSlug(savedPost.workingDraft?.slug ?? savedPost.slug);
        if (savedPost.status === 'published') {
          setSlugManuallyEdited(true);
        }
        setNoindex(savedPost.workingDraft?.noindex ?? savedPost.noindex);
        setNoindexManuallyToggled(false);
        setIsDirty(false);
        setLastSavedAt(
          savedPost.workingDraftUpdatedAt ?? savedPost.updatedAt ?? new Date().toISOString(),
        );
        setSaveState(isAutosave ? 'autosaved' : 'saved');
        setPublishModalMode(null);

        if (wasNew && typeof window !== 'undefined') {
          window.history.replaceState(
            null,
            '',
            `/${locale}/admin/blog/${savedPost.id}/edit`,
          );
        }

        if (!isAutosave) {
          const nextEdStatus = computeClientEditorialStatus(
            savedPost.status,
            savedPost.publishedAt,
          );
          if (saveMode === 'working_draft') {
            setSaveSuccess(
              'Izmene su sačuvane u radnoj verziji. Javni članak ostaje neizmenjen dok ih ne objavite.',
            );
          } else if (saveMode === 'publish_draft') {
            setSaveSuccess(
              `Izmene su objavljene na javnom članku /sr/blog/${savedPost.slug}.`,
            );
          } else if (nextEdStatus === 'scheduled' && savedPost.publishedAt) {
            setSaveSuccess(
              `Objava članka je zakazana za ${formatBelgradeDateTime(savedPost.publishedAt, {
                includeTimeZoneLabel: true,
              })}.`,
            );
          } else if (nextEdStatus === 'published') {
            setSaveSuccess(
              `Članak je objavljen i javno dostupan na /sr/blog/${savedPost.slug}.`,
            );
          } else if (nextEdStatus === 'archived') {
            setSaveSuccess('Članak je bezbedno arhiviran i uklonjen sa javnog bloga.');
          } else {
            setSaveSuccess('Nacrt članka je sačuvan.');
          }
        }

        return true;
      } catch (err) {
        setSaveState('error');
        if (!isAutosave) {
          setSaveError(
            err instanceof Error ? err.message : 'Mrežna greška pri čuvanju članka.',
          );
        }
        return false;
      }
    },
    [
      authorName,
      canLinkVehicles,
      canonicalUrl,
      categoryId,
      content,
      currentPostId,
      editorValidationError,
      excerpt,
      featuredImage,
      featuredImageAlt,
      featuredImageR2Key,
      locale,
      metaDescription,
      noindex,
      noindexManuallyToggled,
      ogImage,
      relatedBrand,
      relatedModel,
      relatedVehicleIds,
      seoTitle,
      slug,
      status,
      tags,
      title,
    ],
  );

  // Debounced autosave (~2.5s after editing stops)
  useEffect(() => {
    if (!isDirty) return;
    if (!title.trim()) return;
    if (saveState === 'saving' || saveState === 'autosaving') return;

    const timer = setTimeout(() => {
      const modeToUse: BlogSaveMode = isCurrentlyLive ? 'working_draft' : 'autosave';
      void performSave({
        targetStatus: status,
        saveMode: modeToUse,
        isAutosave: true,
      });
    }, 2500);

    return () => clearTimeout(timer);
  }, [isCurrentlyLive, isDirty, performSave, saveState, status, title]);

  const handleDiscardWorkingDraft = async () => {
    if (!currentPostId) return;
    setSaveState('saving');
    setSaveError(null);
    try {
      const res = await fetch(`/api/admin/blog/${currentPostId}/draft`, {
        method: 'DELETE',
      });
      const data = (await res.json().catch(() => ({}))) as {
        post?: BlogPostAdminDetail;
        error?: string;
      };
      if (!res.ok || !data.post) {
        throw new Error(data.error || `Greška (${res.status}).`);
      }
      applyPostSnapshotToEditor(data.post, false);
      setSaveState('saved');
      setSaveSuccess('Radna verzija je odbačena. Prikazana je trenutna objavljena verzija.');
    } catch (err) {
      setSaveState('error');
      setSaveError(
        err instanceof Error ? err.message : 'Greška pri odbacivanju radne verzije.',
      );
    }
  };

  const handleConfirmPublishOrSchedule = async () => {
    if (publishTiming === 'now') {
      await performSave({
        targetStatus: 'published',
        targetPublishedAt: new Date().toISOString(),
        saveMode: isCurrentlyLive ? 'publish_draft' : 'manual',
      });
      return;
    }

    const utcIso = belgradeInputValueToUtcIso(scheduleInput);
    if (!utcIso) {
      setSaveError('Izaberite validan datum i vreme zakazivanja.');
      return;
    }
    if (new Date(utcIso).getTime() <= Date.now()) {
      setSaveError('Termin zakazivanja mora biti u budućnosti (Europe/Belgrade).');
      return;
    }
    await performSave({
      targetStatus: 'published',
      targetPublishedAt: utcIso,
      saveMode: 'manual',
    });
  };

  const activeVehicles = availableVehicles.filter((v) => v.status === 'active');
  const filteredVehicles = activeVehicles.filter((v) => {
    const q = vehicleSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      v.title.toLowerCase().includes(q) ||
      v.brand.toLowerCase().includes(q) ||
      v.model.toLowerCase().includes(q)
    );
  });

  const draftPreviewSnapshot: PreviewArticleSnapshot = {
    title,
    slug: slug || slugifySr(title),
    excerpt,
    content,
    featuredImage: featuredImage.trim() || null,
    featuredImageAlt: featuredImageAlt.trim() || null,
    categoryName: categories.find((c) => c.id === categoryId)?.name ?? null,
    authorName,
    tags,
    publishedAt,
  };

  const livePreviewSnapshot: PreviewArticleSnapshot | null =
    isCurrentlyLive && hasWorkingDraft && livePost
      ? {
          title: livePost.title,
          slug: livePost.slug,
          excerpt: livePost.excerpt,
          content: livePost.content,
          featuredImage: livePost.featuredImage,
          featuredImageAlt: livePost.featuredImageAlt,
          categoryName: livePost.category?.name ?? null,
          authorName: livePost.authorName,
          tags: livePost.tags ?? [],
          publishedAt: livePost.publishedAt,
        }
      : null;

  const toggleVehicleSelection = (vehicleId: string) => {
    setRelatedVehicleIds((prev) =>
      prev.includes(vehicleId)
        ? prev.filter((id) => id !== vehicleId)
        : [...prev, vehicleId],
    );
    markDirty();
  };

  const isSavingAny = saveState === 'saving' || saveState === 'autosaving';

  return (
    <div className="mx-auto max-w-[1400px] space-y-4 p-3 min-[390px]:p-4 lg:p-6">
      {/* Top Editorial Toolbar */}
      <div className="flex flex-col justify-between gap-3 rounded-3xl border border-[var(--color-border)] bg-white p-3.5 shadow-xs sm:flex-row sm:items-center sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href={`/${locale}/admin/blog`}
            onClick={(e) => {
              if (
                isDirty &&
                !window.confirm(
                  'Imate nesačuvane izmene. Da li ste sigurni da želite da napustite stranicu?',
                )
              ) {
                e.preventDefault();
              } else {
                router.refresh();
              }
            }}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[var(--color-border)] bg-white text-[var(--color-text-2)] transition hover:border-[var(--accent-border)] hover:text-[var(--accent-dark)]"
            title="Nazad na listu članaka"
          >
            <ArrowLeft size={16} />
          </Link>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                  editorialStatus === 'published'
                    ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                    : editorialStatus === 'scheduled'
                      ? 'border border-blue-200 bg-blue-50 text-blue-700'
                      : editorialStatus === 'archived'
                        ? 'border border-gray-200 bg-gray-100 text-gray-600'
                        : 'border border-amber-200 bg-amber-50 text-amber-800'
                }`}
              >
                {editorialStatus === 'published'
                  ? 'Objavljeno'
                  : editorialStatus === 'scheduled'
                    ? 'Zakazano'
                    : editorialStatus === 'archived'
                      ? 'Arhivirano'
                      : 'Nacrt'}
              </span>

              {hasWorkingDraft && (
                <span
                  data-testid="working-draft-badge"
                  className="rounded-full border border-purple-200 bg-purple-50 px-2.5 py-0.5 text-[10px] font-bold text-purple-700"
                >
                  Radna verzija
                </span>
              )}

              <span
                data-testid="editor-save-status"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-text-muted)]"
              >
                {saveState === 'saving' || saveState === 'autosaving' ? (
                  <>
                    <Loader2 size={12} className="animate-spin text-[var(--accent-dark)]" />
                    {saveState === 'autosaving'
                      ? 'Automatsko čuvanje...'
                      : 'Čuvanje...'}
                  </>
                ) : saveState === 'error' ? (
                  <span className="text-red-600">Greška pri čuvanju</span>
                ) : saveState === 'dirty' || isDirty ? (
                  <span className="text-amber-700">Nesačuvane izmene</span>
                ) : saveState === 'autosaved' && lastSavedAt ? (
                  <span className="text-emerald-700">
                    Automatski sačuvano ({formatBelgradeDateTime(lastSavedAt)})
                  </span>
                ) : saveState === 'saved' && lastSavedAt ? (
                  <span className="text-emerald-700">
                    Sačuvano ({formatBelgradeDateTime(lastSavedAt)})
                  </span>
                ) : (
                  <span>
                    {wordCount} reči ({readingMinutes} min čitanja)
                  </span>
                )}
              </span>
            </div>

            {editorialStatus === 'scheduled' && publishedAt && (
              <p className="mt-0.5 text-[11px] font-semibold text-blue-700">
                Termin objave:{' '}
                {formatBelgradeDateTime(publishedAt, { includeTimeZoneLabel: true })}
              </p>
            )}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="editor-preview-btn"
            onClick={() => setPreviewOpen(true)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-2xl border border-[var(--color-border)] bg-white px-3.5 py-2 text-xs font-bold text-[var(--color-text-2)] transition hover:border-[var(--accent-border)] hover:text-[var(--accent-dark)]"
          >
            <Eye size={14} />
            Pregled
          </button>

          {currentPostId && (
            <button
              type="button"
              data-testid="editor-revisions-btn"
              onClick={() => setRevisionsOpen(true)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-2xl border border-[var(--color-border)] bg-white px-3.5 py-2 text-xs font-bold text-[var(--color-text-2)] transition hover:border-[var(--accent-border)] hover:text-[var(--accent-dark)]"
            >
              <History size={14} />
              Revizije
            </button>
          )}

          {editorialStatus === 'published' && slug && (
            <Link
              href={`/sr/blog/${livePost?.slug || slug}`}
              target="_blank"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-2xl border border-green-200 bg-green-50 px-3 py-2 text-xs font-bold text-green-700 transition hover:bg-green-100"
            >
              <ExternalLink size={13} />
              <span className="hidden sm:inline">Javni URL</span>
            </Link>
          )}

          {isCurrentlyLive ? (
            <>
              <button
                type="button"
                data-testid="save-working-draft-btn"
                disabled={isSavingAny}
                onClick={() =>
                  void performSave({
                    targetStatus: 'published',
                    saveMode: 'working_draft',
                  })
                }
                className="inline-flex min-h-10 items-center gap-1.5 rounded-2xl border border-[var(--color-border)] bg-white px-3.5 py-2 text-xs font-bold text-[var(--color-text)] transition hover:bg-[var(--color-surface-2)] disabled:opacity-50"
              >
                <Save size={14} />
                Sačuvaj radnu verziju
              </button>

              <button
                type="button"
                data-testid="publish-changes-btn"
                disabled={isSavingAny}
                onClick={() => setPublishModalMode('publish_draft')}
                className="btn-gold inline-flex min-h-10 items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-bold shadow-sm disabled:opacity-50"
              >
                <Send size={14} />
                Objavi izmene
              </button>

              <button
                type="button"
                data-testid="unpublish-btn"
                disabled={isSavingAny}
                onClick={() => setPublishModalMode('unpublish')}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 transition hover:bg-amber-100 disabled:opacity-50"
              >
                <RotateCcw size={13} />
                Povuci objavu
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                data-testid="save-draft-btn"
                disabled={isSavingAny}
                onClick={() =>
                  void performSave({
                    targetStatus: 'draft',
                    saveMode: 'manual',
                  })
                }
                className="inline-flex min-h-10 items-center gap-1.5 rounded-2xl border border-[var(--color-border)] bg-white px-3.5 py-2 text-xs font-bold text-[var(--color-text)] transition hover:bg-[var(--color-surface-2)] disabled:opacity-50"
              >
                <Save size={14} />
                Sačuvaj nacrt
              </button>

              <button
                type="button"
                data-testid="open-publish-modal-btn"
                disabled={isSavingAny}
                onClick={() => {
                  setPublishTiming(
                    editorialStatus === 'scheduled' ? 'schedule' : 'now',
                  );
                  if (editorialStatus === 'scheduled' && publishedAt) {
                    setScheduleInput(utcIsoToBelgradeInputValue(publishedAt));
                  }
                  setPublishModalMode('publish_or_schedule');
                }}
                className="btn-gold inline-flex min-h-10 items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-bold shadow-sm disabled:opacity-50"
              >
                <Send size={14} />
                {editorialStatus === 'scheduled' ? 'Izmeni termin / Objavi' : 'Objavi / Zakaži'}
              </button>

              {editorialStatus === 'scheduled' && (
                <button
                  type="button"
                  data-testid="unpublish-btn"
                  disabled={isSavingAny}
                  onClick={() => setPublishModalMode('unpublish')}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 transition hover:bg-amber-100 disabled:opacity-50"
                >
                  <RotateCcw size={13} />
                  Vrati u nacrt
                </button>
              )}
            </>
          )}

          {currentPostId && status !== 'archived' && (
            <button
              type="button"
              onClick={() => setPublishModalMode('archive')}
              className="inline-flex min-h-10 items-center gap-1 rounded-2xl border border-[var(--color-border)] bg-white px-3 py-2 text-xs font-semibold text-[var(--color-text-muted)] transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
              title="Arhiviraj članak"
            >
              <Archive size={14} />
            </button>
          )}

          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-2)] px-3 py-2 text-xs font-bold text-[var(--color-text-2)] transition hover:border-[var(--accent-border)]"
            title="Prikaži ili sakrij podešavanja članka"
          >
            {sidebarOpen ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
            <span className="hidden xl:inline">Podešavanja</span>
          </button>
        </div>
      </div>

      {/* Working Draft Banner for Published Articles */}
      {isCurrentlyLive && hasWorkingDraft && (
        <div
          data-testid="working-draft-banner"
          className="flex flex-col justify-between gap-3 rounded-2xl border border-purple-200 bg-purple-50 px-4 py-3 text-xs text-purple-900 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <Layers size={16} className="mt-0.5 shrink-0 text-purple-700" />
            <div>
              <span className="font-bold">
                Uređujete neobjavljenu radnu verziju članka.
              </span>{' '}
              Javna stranica i dalje prikazuje prethodno objavljenu verziju dok ne potvrdite objavu izmena.
              {workingDraftUpdatedAt && (
                <span className="ml-1 font-semibold">
                  (Radna verzija: {formatBelgradeDateTime(workingDraftUpdatedAt, { includeTimeZoneLabel: true })})
                </span>
              )}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="rounded-xl border border-purple-300 bg-white px-3 py-1.5 font-bold text-purple-900 hover:bg-purple-100"
            >
              Pregledaj izmene
            </button>
            <button
              type="button"
              onClick={() => setPublishModalMode('publish_draft')}
              className="rounded-xl bg-[#11100E] px-3 py-1.5 font-bold text-white hover:bg-black/85"
            >
              Objavi izmene
            </button>
            <button
              type="button"
              data-testid="discard-working-draft-btn"
              onClick={() => void handleDiscardWorkingDraft()}
              className="rounded-xl border border-purple-300 px-3 py-1.5 font-semibold text-purple-800 hover:bg-purple-100"
            >
              Odbaci izmene
            </button>
          </div>
        </div>
      )}

      {/* Error / Success Feedback */}
      {saveError && (
        <div className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
          <AlertCircle size={15} className="shrink-0" />
          <span>{saveError}</span>
        </div>
      )}

      {saveSuccess && (
        <div className="flex items-center gap-2 rounded-2xl border border-green-200 bg-green-50 px-4 py-3 text-xs font-semibold text-green-800">
          <CheckCircle2 size={15} className="shrink-0" />
          <span>{saveSuccess}</span>
        </div>
      )}

      {/* Main Split Workspace: Writing Area + Settings Sidebar */}
      <div
        className={`grid gap-5 ${
          sidebarOpen ? 'lg:grid-cols-[minmax(0,1fr)_350px]' : 'grid-cols-1'
        }`}
      >
        {/* Writing Canvas */}
        <div className="min-w-0 space-y-5 rounded-3xl border border-[var(--color-border)] bg-white p-4 shadow-xs sm:p-6">
          <div className="space-y-1.5">
            <label
              htmlFor="blog-title-input"
              className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]"
            >
              Naslov članka *
            </label>
            <input
              id="blog-title-input"
              data-testid="blog-title-input"
              type="text"
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              placeholder="npr. Volkswagen Golf 7, vodič za kupovinu"
              className="w-full rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-2)]/35 px-4 py-3 text-xl font-extrabold text-[var(--color-text)] outline-none transition focus:border-[var(--accent)] focus:bg-white sm:text-2xl"
              style={{ fontFamily: 'var(--font-display)' }}
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="blog-excerpt-input"
              className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]"
            >
              Kratak uvod / Excerpt (kartica članka i uvod) *
            </label>
            <textarea
              id="blog-excerpt-input"
              data-testid="blog-excerpt-input"
              rows={3}
              value={excerpt}
              onChange={(e) => {
                setExcerpt(e.target.value);
                markDirty();
              }}
              placeholder="Sažet pregled teme članka u 1 do 3 rečenice..."
              className="input-premium w-full rounded-2xl px-3.5 py-3 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                <FileText size={13} />
                Sadržaj članka (blokovi: H2 do H6, paragrafi, liste, citati, tabele, slike, linkovi) *
              </span>
              <span className="text-[11px] font-semibold text-[var(--color-text-muted)]">
                {wordCount} reči · ~{readingMinutes} min
              </span>
            </div>
            <BlogRichTextEditor
              value={content}
              postId={currentPostId ?? undefined}
              syncKey={editorSyncKey}
              onChange={(nextDoc) => {
                setContent(nextDoc);
                markDirty();
              }}
              onValidationError={setEditorValidationError}
            />
          </div>
        </div>

        {/* Settings Sidebar (Ghost / WordPress Document Inspector style) */}
        {sidebarOpen && (
          <aside
            data-testid="editor-settings-sidebar"
            className="space-y-4 lg:sticky lg:top-20 lg:self-start"
          >
            {/* 1. Category & Tags */}
            <section className="space-y-4 rounded-3xl border border-[var(--color-border)] bg-white p-4 shadow-xs">
              <h2 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[var(--color-text)]">
                <Settings2 size={14} className="text-[var(--accent-dark)]" />
                Kategorija i tagovi
              </h2>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                  Kategorija
                </label>
                <select
                  data-testid="blog-category-select"
                  value={categoryId}
                  onChange={(e) => {
                    setCategoryId(e.target.value);
                    markDirty();
                  }}
                  className="input-premium w-full rounded-2xl px-3 py-2.5 text-xs"
                >
                  <option value="">Bez kategorije</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
                <div className="mt-2 flex gap-1.5">
                  <input
                    type="text"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="Nova kategorija..."
                    className="input-premium flex-1 rounded-xl px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={creatingCategory || !newCategoryName.trim()}
                    onClick={handleCreateQuickCategory}
                    className="inline-flex items-center gap-1 rounded-xl border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-xs font-bold text-[var(--color-text-2)] hover:border-[var(--accent-border)] disabled:opacity-50"
                  >
                    <Plus size={12} />
                    Dodaj
                  </button>
                </div>
              </div>

              <div className="space-y-1.5 border-t border-[var(--color-border)] pt-3">
                <label
                  htmlFor="blog-tag-input"
                  className="block text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]"
                >
                  Tagovi
                </label>
                <div className="flex gap-1.5">
                  <input
                    id="blog-tag-input"
                    data-testid="blog-tag-input"
                    type="text"
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault();
                        addTag(tagInput);
                      }
                    }}
                    placeholder="Dodaj tag i pritisni Enter..."
                    className="input-premium flex-1 rounded-xl px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    data-testid="blog-tag-add-btn"
                    onClick={() => addTag(tagInput)}
                    disabled={!tagInput.trim()}
                    className="inline-flex items-center gap-1 rounded-xl border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-xs font-bold disabled:opacity-40"
                  >
                    <Plus size={12} />
                  </button>
                </div>

                {tags.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {tags.map((t) => (
                      <span
                        key={t}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent-dark)]"
                      >
                        #{t}
                        <button
                          type="button"
                          onClick={() => removeTag(t)}
                          aria-label={`Ukloni tag ${t}`}
                          className="text-[var(--color-text-muted)] hover:text-red-600"
                        >
                          <X size={10} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {allKnownTags.some(
                  (known) => !tags.some((t) => t.toLowerCase() === known.toLowerCase()),
                ) && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {allKnownTags
                      .filter(
                        (known) =>
                          !tags.some((t) => t.toLowerCase() === known.toLowerCase()),
                      )
                      .slice(0, 6)
                      .map((suggestion) => (
                        <button
                          key={suggestion}
                          type="button"
                          onClick={() => addTag(suggestion)}
                          className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)]/70 px-2 py-0.5 text-[10px] font-semibold text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
                        >
                          + {suggestion}
                        </button>
                      ))}
                  </div>
                )}
              </div>

              <div className="space-y-1.5 border-t border-[var(--color-border)] pt-3">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                  Autor
                </label>
                <input
                  type="text"
                  value={authorName}
                  onChange={(e) => {
                    setAuthorName(e.target.value);
                    markDirty();
                  }}
                  placeholder="Moj Auto Diler"
                  className="input-premium w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
            </section>

            {/* 2. Featured Image & Alt */}
            <section className="space-y-3 rounded-3xl border border-[var(--color-border)] bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[var(--color-text)]">
                  <ImageIcon size={14} className="text-[var(--accent-dark)]" />
                  Naslovna slika
                </h2>
                <input
                  ref={featuredInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFeaturedUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingFeatured}
                  onClick={() => featuredInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#11100E] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-black/85 disabled:opacity-50"
                >
                  <Upload size={12} />
                  {uploadingFeatured ? 'Otpremanje...' : 'Otpremi'}
                </button>
              </div>

              {featuredImage && (
                <div className="relative overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-2)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={featuredImage}
                    alt={featuredImageAlt || 'Preview'}
                    className="max-h-40 w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setFeaturedImage('');
                      setFeaturedImageR2Key(null);
                      markDirty();
                    }}
                    className="absolute top-2 right-2 rounded-lg bg-black/70 p-1 text-white hover:bg-black"
                    title="Ukloni sliku"
                  >
                    <X size={12} />
                  </button>
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                  URL naslovne slike
                </label>
                <input
                  type="text"
                  value={featuredImage}
                  onChange={(e) => {
                    setFeaturedImage(e.target.value);
                    markDirty();
                  }}
                  placeholder="https://... ili /blog/..."
                  className="input-premium w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                  Alt tekst slike {featuredImage.trim() ? '*' : ''}
                </label>
                <input
                  type="text"
                  value={featuredImageAlt}
                  onChange={(e) => {
                    setFeaturedImageAlt(e.target.value);
                    markDirty();
                  }}
                  placeholder="Opis slike za pristupačnost i SEO"
                  className="input-premium w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
            </section>

            {/* 3. Slug, SEO & OG Image */}
            <section className="space-y-3 rounded-3xl border border-[var(--color-border)] bg-white p-4 shadow-xs">
              <h2 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[var(--color-text)]">
                <Tag size={14} className="text-[var(--accent-dark)]" />
                URL Slug i SEO
              </h2>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                  URL Slug *
                </label>
                <div className="flex gap-1.5">
                  <input
                    data-testid="blog-slug-input"
                    type="text"
                    value={slug}
                    onChange={(e) => handleSlugChange(e.target.value)}
                    placeholder="volkswagen-golf-7-vodic"
                    className="input-premium flex-1 rounded-xl px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setSlug(slugifySr(title));
                      setSlugManuallyEdited(false);
                      markDirty();
                    }}
                    className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-2)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--color-text-2)]"
                  >
                    Auto
                  </button>
                </div>
                <p className="truncate text-[11px] text-[var(--color-text-muted)]">
                  /sr/blog/{slug || slugifySr(title) || '...'}
                </p>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                  SEO naslov
                </label>
                <input
                  data-testid="blog-seo-title-input"
                  type="text"
                  value={seoTitle}
                  onChange={(e) => {
                    setSeoTitle(e.target.value);
                    markDirty();
                  }}
                  placeholder={title || 'SEO naslov za Google pretragu'}
                  className="input-premium w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                    Meta opis
                  </label>
                  <span className="text-[10px] text-[var(--color-text-muted)]">
                    {metaDescription.length}/160
                  </span>
                </div>
                <textarea
                  data-testid="blog-meta-description-input"
                  rows={2}
                  value={metaDescription}
                  onChange={(e) => {
                    setMetaDescription(e.target.value);
                    markDirty();
                  }}
                  placeholder={excerpt || 'Opis članka za pretraživače...'}
                  className="input-premium w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                    OG slika URL
                  </label>
                  <input
                    ref={ogInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleOgUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingOg}
                    onClick={() => ogInputRef.current?.click()}
                    className="text-[11px] font-bold text-[var(--accent-dark)] hover:underline disabled:opacity-50"
                  >
                    {uploadingOg ? 'Otpremanje...' : 'Otpremi OG sliku'}
                  </button>
                </div>
                <input
                  data-testid="blog-og-image-input"
                  type="text"
                  value={ogImage}
                  onChange={(e) => {
                    setOgImage(e.target.value);
                    markDirty();
                  }}
                  placeholder={featuredImage || 'https://...'}
                  className="input-premium w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                  Canonical URL (opciono)
                </label>
                <input
                  type="text"
                  value={canonicalUrl}
                  onChange={(e) => {
                    setCanonicalUrl(e.target.value);
                    markDirty();
                  }}
                  placeholder="/sr/blog/..."
                  className="input-premium w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-2)]/50 p-3">
                <input
                  type="checkbox"
                  checked={noindex}
                  onChange={(e) => {
                    setNoindex(e.target.checked);
                    setNoindexManuallyToggled(true);
                    markDirty();
                  }}
                  className="h-4 w-4 rounded accent-[#11100E]"
                />
                <div className="text-[11px] leading-snug">
                  <span className="font-bold text-[var(--color-text)]">
                    Sakrij iz pretrage (noindex)
                  </span>
                </div>
              </label>
            </section>

            {/* 4. Related Vehicles (ADMIN/MANAGER only) */}
            {canLinkVehicles && (
              <section className="space-y-3 rounded-3xl border border-[var(--color-border)] bg-white p-4 shadow-xs">
                <h2 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[var(--color-text)]">
                  <Car size={14} className="text-[var(--accent-dark)]" />
                  Povezana vozila ({relatedVehicleIds.length})
                </h2>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={relatedBrand}
                    onChange={(e) => {
                      setRelatedBrand(e.target.value);
                      markDirty();
                    }}
                    placeholder="Marka (npr. VW)"
                    className="input-premium rounded-xl px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={relatedModel}
                    onChange={(e) => {
                      setRelatedModel(e.target.value);
                      markDirty();
                    }}
                    placeholder="Model (npr. Golf)"
                    className="input-premium rounded-xl px-2.5 py-1.5 text-xs"
                  />
                </div>
                <input
                  type="text"
                  value={vehicleSearch}
                  onChange={(e) => setVehicleSearch(e.target.value)}
                  placeholder="Pretraži aktivna vozila..."
                  className="input-premium w-full rounded-xl px-2.5 py-1.5 text-xs"
                />
                <div className="max-h-48 divide-y divide-[var(--color-border)] overflow-y-auto rounded-2xl border border-[var(--color-border)]">
                  {filteredVehicles.length === 0 ? (
                    <p className="p-3 text-center text-[11px] text-[var(--color-text-muted)]">
                      Nema aktivnih vozila.
                    </p>
                  ) : (
                    filteredVehicles.map((v) => (
                      <label
                        key={v.id}
                        className="flex cursor-pointer items-center gap-2 px-3 py-2 text-xs hover:bg-black/[0.02]"
                      >
                        <input
                          type="checkbox"
                          checked={relatedVehicleIds.includes(v.id)}
                          onChange={() => toggleVehicleSelection(v.id)}
                          className="h-3.5 w-3.5 rounded accent-[#11100E]"
                        />
                        <span className="truncate font-semibold text-[var(--color-text)]">
                          {v.title} ({v.year})
                        </span>
                      </label>
                    ))
                  )}
                </div>
              </section>
            )}
          </aside>
        )}
      </div>

      {/* Preview Modal (Desktop / Mobile + Working Draft vs Live) */}
      <BlogPreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        draftSnapshot={draftPreviewSnapshot}
        liveSnapshot={livePreviewSnapshot}
      />

      {/* Revisions Drawer */}
      {currentPostId && (
        <BlogRevisionsDrawer
          open={revisionsOpen}
          postId={currentPostId}
          isLivePublished={isCurrentlyLive}
          onClose={() => setRevisionsOpen(false)}
          onRestored={(restored) => {
            applyPostSnapshotToEditor(restored, Boolean(restored.hasWorkingDraft));
            setSaveState('saved');
            setSaveSuccess(
              restored.hasWorkingDraft
                ? 'Izabrana revizija je vraćena u radnu verziju. Javni članak ostaje neizmenjen dok ne objavite izmene.'
                : 'Izabrana revizija je uspešno vraćena.',
            );
          }}
        />
      )}

      {/* Confirmation Modals for Publish, Schedule, Publish Working Draft, Unpublish, Archive */}
      {publishModalMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-3xl border border-[var(--color-border)] bg-white p-6 shadow-2xl">
            {publishModalMode === 'publish_or_schedule' && (
              <>
                <h3
                  className="text-lg font-extrabold text-[var(--color-text)]"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Objava ili zakazivanje članka
                </h3>
                <p className="mt-1.5 text-xs leading-5 text-[var(--color-text-muted)]">
                  Izaberite da li želite da članak odmah postane javan ili da ga zakažete u vremenskoj zoni Europe/Belgrade.
                </p>

                <div className="mt-4 space-y-2.5">
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-[var(--color-border)] p-3 hover:border-[var(--accent-border)]">
                    <input
                      type="radio"
                      name="publishTiming"
                      checked={publishTiming === 'now'}
                      onChange={() => setPublishTiming('now')}
                      className="mt-0.5 accent-[#11100E]"
                    />
                    <div>
                      <div className="text-xs font-bold text-[var(--color-text)]">
                        Objavi odmah
                      </div>
                      <div className="text-[11px] text-[var(--color-text-muted)]">
                        Članak odmah postaje vidljiv na /sr/blog/{slug || slugifySr(title) || '...'} i u sitemapu.
                      </div>
                    </div>
                  </label>

                  <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-[var(--color-border)] p-3 hover:border-[var(--accent-border)]">
                    <input
                      type="radio"
                      name="publishTiming"
                      checked={publishTiming === 'schedule'}
                      onChange={() => setPublishTiming('schedule')}
                      className="mt-0.5 accent-[#11100E]"
                    />
                    <div className="flex-1 space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--color-text)]">
                        <CalendarClock size={14} className="text-blue-600" />
                        Zakaži objavu (Europe/Belgrade)
                      </div>
                      <input
                        type="datetime-local"
                        data-testid="schedule-datetime-input"
                        value={scheduleInput}
                        onChange={(e) => {
                          setScheduleInput(e.target.value);
                          setPublishTiming('schedule');
                        }}
                        className="input-premium w-full rounded-xl px-3 py-2 text-xs"
                      />
                      <p className="text-[11px] text-[var(--color-text-muted)]">
                        Pre zakazanog termina članak ostaje sakriven sa javnog bloga i van sitemapa.
                      </p>
                    </div>
                  </label>
                </div>

                <div className="mt-5 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPublishModalMode(null)}
                    className="rounded-xl border border-[var(--color-border)] px-4 py-2 text-xs font-bold text-[var(--color-text-2)]"
                  >
                    Otkaži
                  </button>
                  <button
                    type="button"
                    data-testid="confirm-publish-modal-btn"
                    disabled={isSavingAny}
                    onClick={() => void handleConfirmPublishOrSchedule()}
                    className="btn-gold rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50"
                  >
                    {publishTiming === 'schedule' ? 'Potvrdi zakazivanje' : 'Potvrdi objavu'}
                  </button>
                </div>
              </>
            )}

            {publishModalMode === 'publish_draft' && (
              <>
                <h3
                  className="text-lg font-extrabold text-[var(--color-text)]"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Objavljivanje izmena
                </h3>
                <p className="mt-2 text-xs leading-5 text-[var(--color-text-muted)]">
                  Potvrdom će izmene iz radne verzije zameniti trenutni javni sadržaj članka na /sr/blog/{slug}.
                </p>
                <div className="mt-5 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPublishModalMode(null)}
                    className="rounded-xl border border-[var(--color-border)] px-4 py-2 text-xs font-bold text-[var(--color-text-2)]"
                  >
                    Otkaži
                  </button>
                  <button
                    type="button"
                    data-testid="confirm-publish-changes-btn"
                    disabled={isSavingAny}
                    onClick={() =>
                      void performSave({
                        targetStatus: 'published',
                        saveMode: 'publish_draft',
                      })
                    }
                    className="btn-gold rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50"
                  >
                    Potvrdi i objavi izmene
                  </button>
                </div>
              </>
            )}

            {publishModalMode === 'unpublish' && (
              <>
                <h3
                  className="text-lg font-extrabold text-[var(--color-text)]"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Povlačenje objave
                </h3>
                <p className="mt-2 text-xs leading-5 text-[var(--color-text-muted)]">
                  Da li ste sigurni da želite da povučete objavu? Članak će biti prebačen u nacrte (Draft) i uklonjen sa javnog bloga i sitemapa.
                </p>
                <div className="mt-5 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPublishModalMode(null)}
                    className="rounded-xl border border-[var(--color-border)] px-4 py-2 text-xs font-bold text-[var(--color-text-2)]"
                  >
                    Otkaži
                  </button>
                  <button
                    type="button"
                    data-testid="confirm-unpublish-btn"
                    disabled={isSavingAny}
                    onClick={() =>
                      void performSave({
                        targetStatus: 'draft',
                        saveMode: 'manual',
                      })
                    }
                    className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                  >
                    Potvrdi povlačenje
                  </button>
                </div>
              </>
            )}

            {publishModalMode === 'archive' && (
              <>
                <h3
                  className="text-lg font-extrabold text-[var(--color-text)]"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Arhiviranje članka
                </h3>
                <p className="mt-2 text-xs leading-5 text-[var(--color-text-muted)]">
                  Članak će biti arhiviran i uklonjen sa javnog bloga. Možete ga kasnije vratiti u nacrte.
                </p>
                <div className="mt-5 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPublishModalMode(null)}
                    className="rounded-xl border border-[var(--color-border)] px-4 py-2 text-xs font-bold text-[var(--color-text-2)]"
                  >
                    Otkaži
                  </button>
                  <button
                    type="button"
                    disabled={isSavingAny}
                    onClick={() =>
                      void performSave({
                        targetStatus: 'archived',
                        saveMode: 'manual',
                      })
                    }
                    className="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                  >
                    Potvrdi arhiviranje
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

import {
  Prisma,
  type BlogCategory as PrismaBlogCategory,
  type BlogPost as PrismaBlogPost,
  type BlogPostRelation as PrismaBlogPostRelation,
  type BlogPostRevision as PrismaBlogPostRevision,
  type BlogPostStatus as PrismaBlogPostStatus,
  type BlogPostVehicle as PrismaBlogPostVehicle,
  type Dealer as PrismaDealer,
  type Vehicle as PrismaVehicle,
  type VehicleMedia as PrismaVehicleMedia,
} from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { toAppVehicle } from '@/lib/db/mappers';
import { slugifySr } from '@/lib/utils';
import { getBlogTrackingId } from '@/lib/blog-tracking';
import {
  assertSafeText,
  BlogContentValidationError,
  parseBlogContent,
  sanitizeBlogImageUrl,
  sanitizeBlogLinkUrl,
  serializeBlogContent,
  validateAffiliatePlacement,
} from '@/lib/blog-content';
import type {
  AffiliatePlacement,
  BlogActorInfo,
  BlogCategory,
  BlogContentDocument,
  BlogEditorialStatus,
  BlogLocale,
  BlogPostAdminDetail,
  BlogPostAdminListOptions,
  BlogPostAdminSummary,
  BlogPostPublicDetail,
  BlogPostPublicListOptions,
  BlogPostPublicSummary,
  BlogPostRevisionItem,
  BlogPostStatus,
  BlogRelatedPostSummary,
  BlogTagSummary,
  BlogWorkingDraft,
  CreateBlogPostInput,
  PaginatedBlogResult,
  UpdateBlogPostInput,
} from '@/types/blog';
import type { Vehicle } from '@/types/vehicle';

// ─── Errors ───────────────────────────────────────────────────────────────────

export class BlogNotFoundError extends Error {
  constructor(message = 'Blog post not found.') {
    super(message);
    this.name = 'BlogNotFoundError';
  }
}

export class BlogSlugConflictError extends Error {
  readonly slug: string;
  constructor(slug: string) {
    super(`A blog post with slug "${slug}" already exists.`);
    this.name = 'BlogSlugConflictError';
    this.slug = slug;
  }
}

// ─── Status Mappers ───────────────────────────────────────────────────────────

export function toDbBlogStatus(status: BlogPostStatus | undefined): PrismaBlogPostStatus {
  const map: Record<BlogPostStatus, PrismaBlogPostStatus> = {
    draft: 'DRAFT',
    published: 'PUBLISHED',
    archived: 'ARCHIVED',
  };
  return status ? (map[status] ?? 'DRAFT') : 'DRAFT';
}

export function toAppBlogStatus(status: PrismaBlogPostStatus): BlogPostStatus {
  const map: Record<PrismaBlogPostStatus, BlogPostStatus> = {
    DRAFT: 'draft',
    PUBLISHED: 'published',
    ARCHIVED: 'archived',
  };
  return map[status] ?? 'draft';
}

export function computeBlogEditorialStatus(
  status: BlogPostStatus,
  publishedAt: Date | string | null | undefined,
  now: Date = new Date(),
): BlogEditorialStatus {
  if (status === 'archived') return 'archived';
  if (status === 'draft') return 'draft';
  if (publishedAt) {
    const pubDate = publishedAt instanceof Date ? publishedAt : new Date(publishedAt);
    if (!Number.isNaN(pubDate.getTime()) && pubDate.getTime() > now.getTime()) {
      return 'scheduled';
    }
  }
  return 'published';
}

export function normalizeBlogTags(tags: readonly string[] | undefined): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const raw of tags) {
    const cleaned = assertSafeText(String(raw ?? ''), 'tags').trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(cleaned);
    if (normalized.length >= 20) break;
  }
  return normalized;
}

export function toAppBlogCategory(row: PrismaBlogCategory): BlogCategory {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// ─── Pagination Helpers ───────────────────────────────────────────────────────

export const DEFAULT_BLOG_PAGE_SIZE = 12;
export const MAX_BLOG_PAGE_SIZE = 50;

export function normalizePagination(
  page?: number,
  pageSize?: number,
): { page: number; pageSize: number; skip: number; take: number } {
  const safePage =
    typeof page === 'number' && Number.isFinite(page) && page >= 1
      ? Math.floor(page)
      : 1;
  const rawSize =
    typeof pageSize === 'number' && Number.isFinite(pageSize) && pageSize >= 1
      ? Math.floor(pageSize)
      : DEFAULT_BLOG_PAGE_SIZE;
  const safePageSize = Math.min(rawSize, MAX_BLOG_PAGE_SIZE);

  return {
    page: safePage,
    pageSize: safePageSize,
    skip: (safePage - 1) * safePageSize,
    take: safePageSize,
  };
}

// ─── DB Client Contract (supports dependency injection for isolated unit tests)

type PrismaPostWithAdminRelations = PrismaBlogPost & {
  category?: PrismaBlogCategory | null;
  relatedVehicles?: PrismaBlogPostVehicle[];
  relatedFrom?: PrismaBlogPostRelation[];
  _count?: { revisions?: number };
};

type PrismaVehicleWithDealer = PrismaVehicle & {
  dealer?: PrismaDealer | null;
  media?: PrismaVehicleMedia[];
};

type PrismaPostWithPublicRelations = PrismaBlogPost & {
  category?: PrismaBlogCategory | null;
  relatedVehicles?: Array<
    PrismaBlogPostVehicle & {
      vehicle: PrismaVehicleWithDealer;
    }
  >;
  relatedFrom?: Array<
    PrismaBlogPostRelation & {
      relatedPost: PrismaBlogPost & { category?: PrismaBlogCategory | null };
    }
  >;
};

export type BlogDatabaseClient = Pick<
  typeof prisma,
  'blogPost' | 'blogCategory' | 'blogPostVehicle' | 'blogPostRelation' | 'vehicle' | '$transaction'
> & {
  blogPostRevision?: typeof prisma.blogPostRevision;
};

// ─── Row Mappers ──────────────────────────────────────────────────────────────

function parseWorkingDraft(
  rawDraft: unknown,
  updatedAt: Date | null | undefined,
): BlogWorkingDraft | null {
  if (!rawDraft || typeof rawDraft !== 'object') return null;
  const d = rawDraft as Record<string, unknown>;
  if (typeof d.title !== 'string' || typeof d.slug !== 'string') return null;
  const rawContent =
    typeof d.content === 'string'
      ? d.content
      : d.content
        ? JSON.stringify(d.content)
        : '';
  return {
    title: d.title,
    slug: d.slug,
    excerpt: typeof d.excerpt === 'string' ? d.excerpt : '',
    content: parseBlogContent(rawContent, { fallbackOnCorrupt: true }),
    featuredImage: sanitizeBlogImageUrl(typeof d.featuredImage === 'string' ? d.featuredImage : null),
    featuredImageAlt: typeof d.featuredImageAlt === 'string' ? d.featuredImageAlt : null,
    featuredImageR2Key: typeof d.featuredImageR2Key === 'string' ? d.featuredImageR2Key : null,
    seoTitle: typeof d.seoTitle === 'string' ? d.seoTitle : null,
    metaDescription: typeof d.metaDescription === 'string' ? d.metaDescription : null,
    ogImage: sanitizeBlogImageUrl(typeof d.ogImage === 'string' ? d.ogImage : null),
    canonicalUrl: typeof d.canonicalUrl === 'string' ? d.canonicalUrl : null,
    noindex: Boolean(d.noindex),
    authorName: typeof d.authorName === 'string' && d.authorName.trim() ? d.authorName : 'Moj Auto Diler',
    categoryId: typeof d.categoryId === 'string' && d.categoryId.trim() ? d.categoryId : null,
    tags: Array.isArray(d.tags) ? d.tags.map((t) => String(t)).filter(Boolean) : [],
    updatedAt:
      typeof d.updatedAt === 'string'
        ? d.updatedAt
        : updatedAt
          ? updatedAt.toISOString()
          : new Date().toISOString(),
  };
}

function toAdminSummary(
  row: PrismaBlogPost & { category?: PrismaBlogCategory | null },
): BlogPostAdminSummary {
  const appStatus = toAppBlogStatus(row.status);
  const rawTags = (row as { tags?: string[] }).tags;
  const rawDraft = (row as { workingDraft?: unknown }).workingDraft;
  const rawDraftUpdatedAt = (row as { workingDraftUpdatedAt?: Date | null }).workingDraftUpdatedAt;
  return {
    id: row.id,
    trackingId: getBlogTrackingId(row),
    slug: row.slug,
    locale: 'sr',
    title: row.title,
    excerpt: row.excerpt,
    featuredImage: sanitizeBlogImageUrl(row.featuredImage),
    featuredImageAlt: row.featuredImageAlt ?? null,
    authorName: row.authorName,
    categoryId: row.categoryId ?? null,
    category: row.category ? toAppBlogCategory(row.category) : null,
    tags: Array.isArray(rawTags) ? rawTags : [],
    status: appStatus,
    editorialStatus: computeBlogEditorialStatus(appStatus, row.publishedAt),
    hasWorkingDraft: Boolean(rawDraft),
    workingDraftUpdatedAt: rawDraftUpdatedAt ? rawDraftUpdatedAt.toISOString() : null,
    noindex: row.noindex,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toAdminDetail(row: PrismaPostWithAdminRelations): BlogPostAdminDetail {
  const summary = toAdminSummary(row);
  const rawDraft = (row as { workingDraft?: unknown }).workingDraft;
  const rawDraftUpdatedAt = (row as { workingDraftUpdatedAt?: Date | null }).workingDraftUpdatedAt;
  return {
    ...summary,
    content: parseBlogContent(row.content, { fallbackOnCorrupt: true }),
    rawContent: row.content,
    featuredImageR2Key: row.featuredImageR2Key ?? null,
    seoTitle: row.seoTitle ?? null,
    metaDescription: row.metaDescription ?? null,
    ogImage: sanitizeBlogImageUrl(row.ogImage),
    canonicalUrl: row.canonicalUrl ?? null,
    relatedBrand: row.relatedBrand ?? null,
    relatedModel: row.relatedModel ?? null,
    affiliateCtaEnabled: row.affiliateCtaEnabled,
    affiliatePlacement: validateAffiliatePlacement(row.affiliatePlacement),
    affiliateLabel: row.affiliateLabel ?? null,
    relatedVehicleIds: (row.relatedVehicles ?? [])
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((rv) => rv.vehicleId),
    relatedPostIds: (row.relatedFrom ?? [])
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((rp) => rp.relatedPostId),
    workingDraft: parseWorkingDraft(rawDraft, rawDraftUpdatedAt),
    revisionCount: row._count?.revisions ?? 0,
  };
}

function toAppBlogRevision(row: PrismaBlogPostRevision): BlogPostRevisionItem {
  return {
    id: row.id,
    postId: row.postId,
    revisionNumber: row.revisionNumber,
    action: row.action,
    status: toAppBlogStatus(row.status),
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    title: row.title,
    slug: row.slug,
    excerpt: row.excerpt,
    content: parseBlogContent(row.content, { fallbackOnCorrupt: true }),
    featuredImage: sanitizeBlogImageUrl(row.featuredImage),
    featuredImageAlt: row.featuredImageAlt ?? null,
    seoTitle: row.seoTitle ?? null,
    metaDescription: row.metaDescription ?? null,
    ogImage: sanitizeBlogImageUrl(row.ogImage),
    canonicalUrl: row.canonicalUrl ?? null,
    noindex: row.noindex,
    authorName: row.authorName,
    categoryId: row.categoryId ?? null,
    tags: Array.isArray(row.tags) ? row.tags : [],
    createdByEmail: row.createdByEmail ?? null,
    createdByName: row.createdByName ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function toPublicSummary(
  row: PrismaBlogPost & { category?: PrismaBlogCategory | null },
): BlogPostPublicSummary {
  const publishedIso = (row.publishedAt ?? row.createdAt).toISOString();
  return {
    id: row.id,
    slug: row.slug,
    locale: 'sr',
    title: row.title,
    excerpt: row.excerpt,
    featuredImage: sanitizeBlogImageUrl(row.featuredImage),
    featuredImageAlt: row.featuredImageAlt ?? null,
    authorName: row.authorName,
    category: row.category ? toAppBlogCategory(row.category) : null,
    publishedAt: publishedIso,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toRelatedPostSummary(
  row: PrismaBlogPost & { category?: PrismaBlogCategory | null },
): BlogRelatedPostSummary {
  return {
    id: row.id,
    slug: row.slug,
    locale: 'sr',
    title: row.title,
    excerpt: row.excerpt,
    featuredImage: sanitizeBlogImageUrl(row.featuredImage),
    featuredImageAlt: row.featuredImageAlt ?? null,
    category: row.category ? toAppBlogCategory(row.category) : null,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
  };
}

// ─── Input Normalization & Validation ─────────────────────────────────────────

function normalizeOptionalString(
  value: string | null | undefined,
  fieldName: string,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const cleaned = assertSafeText(value, fieldName).trim();
  return cleaned.length > 0 ? cleaned : null;
}

function normalizeOptionalImageUrl(
  value: string | null | undefined,
  fieldName: string,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value.trim() === '') return null;
  const safe = sanitizeBlogImageUrl(value);
  if (!safe) {
    throw new BlogContentValidationError(`${fieldName} must be a valid HTTP(S) or root-relative image URL.`);
  }
  return safe;
}

function normalizeOptionalCanonicalUrl(
  value: string | null | undefined,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value.trim() === '') return null;
  const safe = sanitizeBlogLinkUrl(value);
  if (!safe || (!safe.startsWith('https://') && !safe.startsWith('http://') && !safe.startsWith('/'))) {
    throw new BlogContentValidationError('canonicalUrl must be a valid HTTP(S) URL or internal path.');
  }
  return safe;
}

/**
 * Infers the `blog/{scope}/{filename}` R2 object key from a public URL if it
 * resides under `/blog/`. Ensures temporary (`blog/tmp-...`) and permanent
 * (`blog/{postId}/...`) R2 keys are always tracked on the BlogPost record.
 */
export function inferBlogR2KeyFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const pathname = url.startsWith('/') ? url : new URL(url).pathname;
    const match = pathname.match(/\/?(blog\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9._-]+)$/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

function isMissingDatabaseOrTableError(err: unknown): boolean {
  const code = (err as { code?: string })?.code ?? '';
  const msg = err instanceof Error ? err.message : String(err);
  return (
    code === 'P2021' ||
    code === 'P1001' ||
    code === 'P1002' ||
    msg.includes('does not exist') ||
    msg.includes('DATABASE_URL')
  );
}

function normalizeDate(value: Date | string | null | undefined): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new BlogContentValidationError('publishedAt must be a valid date.');
  }
  return date;
}

function resolveSlug(rawSlug: string | undefined, fallbackTitle: string): string {
  const source = rawSlug && rawSlug.trim().length > 0 ? rawSlug : fallbackTitle;
  const slug = slugifySr(source);
  if (!slug) {
    throw new BlogContentValidationError(
      'Unable to generate a valid Serbian URL slug from the provided slug or title.',
    );
  }
  return slug;
}

function deduplicateIds(ids: string[] | undefined, excludeId?: string): string[] | undefined {
  if (ids === undefined) return undefined;
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of ids) {
    const id = String(raw ?? '').trim();
    if (!id || id === excludeId || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

/**
 * Filters a list of Prisma Vehicle records so ONLY active (`AVAILABLE`) vehicles
 * belonging to active (non-hidden) dealers are returned.
 * `SOLD`, `HIDDEN`, and `RESERVED` vehicles are strictly excluded.
 */
export function filterAvailableVehicleRows(
  rows: PrismaVehicleWithDealer[],
): Vehicle[] {
  const seenIds = new Set<string>();
  const active: Vehicle[] = [];

  for (const row of rows) {
    if (!row || row.status !== 'AVAILABLE') continue;
    if (row.dealer && row.dealer.status === 'HIDDEN') continue;
    if (seenIds.has(row.id)) continue;
    seenIds.add(row.id);
    active.push(toAppVehicle(row));
  }

  return active;
}

// ─── Related Vehicle Resolution (Section 7) ──────────────────────────────────

/**
 * Resolves up to `limit` active (`AVAILABLE`) vehicles related to a blog post.
 *
 * Resolution priority:
 *   1. Explicitly linked vehicles in `BlogPostVehicle` (ordered by `sortOrder ASC`)
 *      whose current status is `AVAILABLE` (and dealer is not `HIDDEN`).
 *   2. Optional fallback matching by `relatedBrand` (and optional `relatedModel`)
 *      for `AVAILABLE` vehicles when fewer than `limit` manual matches exist.
 *
 * `SOLD`, `HIDDEN`, and `RESERVED` vehicles are NEVER returned.
 */
export async function getRelatedAvailableVehiclesForPost(
  params: {
    postId?: string;
    manualVehicles?: PrismaVehicleWithDealer[];
    relatedBrand?: string | null;
    relatedModel?: string | null;
    limit?: number;
  },
  db: BlogDatabaseClient = prisma,
): Promise<Vehicle[]> {
  const limit = Math.max(1, Math.min(params.limit ?? 4, 12));

  let manualRows: PrismaVehicleWithDealer[] = [];
  if (params.manualVehicles) {
    manualRows = params.manualVehicles;
  } else if (params.postId) {
    const joinRows = await db.blogPostVehicle.findMany({
      where: {
        postId: params.postId,
        vehicle: {
          status: 'AVAILABLE',
          OR: [{ dealerId: null }, { dealer: { status: 'ACTIVE' } }],
        },
      },
      orderBy: { sortOrder: 'asc' },
      take: limit,
      include: {
        vehicle: {
          include: { dealer: true },
        },
      },
    });
    manualRows = joinRows.map((jr) => jr.vehicle);
  }

  const manualActive = filterAvailableVehicleRows(manualRows).slice(0, limit);
  if (manualActive.length >= limit || !params.relatedBrand?.trim()) {
    return manualActive;
  }

  const remaining = limit - manualActive.length;
  const excludeIds = manualActive.map((v) => v.id);
  const brand = params.relatedBrand.trim();
  const model = params.relatedModel?.trim();

  const fallbackRows = await db.vehicle.findMany({
    where: {
      status: 'AVAILABLE',
      brand: { equals: brand, mode: 'insensitive' },
      ...(model ? { model: { contains: model, mode: 'insensitive' } } : {}),
      ...(excludeIds.length > 0 ? { id: { notIn: excludeIds } } : {}),
      OR: [{ dealerId: null }, { dealer: { status: 'ACTIVE' } }],
    },
    orderBy: [{ featured: 'desc' }, { createdAt: 'desc' }],
    take: remaining,
    include: { dealer: true },
  });

  const combined = [...manualRows, ...fallbackRows];
  return filterAvailableVehicleRows(combined).slice(0, limit);
}

// ─── Helpers: Excerpt Fallback & Revision Snapshots ───────────────────────────

function extractExcerptFallback(content: BlogContentDocument | string | undefined, fallbackTitle: string): string {
  try {
    const serialized =
      typeof content === 'string'
        ? content
        : content
          ? serializeBlogContent(content)
          : '';
    if (serialized) {
      const parsed = parseBlogContent(serialized, { fallbackOnCorrupt: true });
      for (const block of parsed.blocks) {
        if (block.type === 'paragraph' || block.type === 'heading' || block.type === 'blockquote') {
          const text = block.children
            .map((c) => ('text' in c && typeof c.text === 'string' ? c.text : ''))
            .join('')
            .trim();
          if (text) return text.slice(0, 180);
        }
      }
    }
  } catch {
    // ignore fallback extraction error
  }
  return fallbackTitle.slice(0, 180);
}

async function recordRevisionSnapshot(
  postRow: PrismaBlogPost,
  action: string,
  actor: BlogActorInfo | undefined,
  db: BlogDatabaseClient,
): Promise<void> {
  if (!db.blogPostRevision || typeof db.blogPostRevision.create !== 'function') {
    return;
  }
  const latest = await db.blogPostRevision.findFirst({
    where: { postId: postRow.id },
    orderBy: { revisionNumber: 'desc' },
    select: { revisionNumber: true },
  });
  const revisionNumber = (latest?.revisionNumber ?? 0) + 1;
  const rawTags = (postRow as { tags?: string[] }).tags;

  await db.blogPostRevision.create({
    data: {
      postId: postRow.id,
      revisionNumber,
      action,
      status: postRow.status,
      publishedAt: postRow.publishedAt,
      title: postRow.title,
      slug: postRow.slug,
      excerpt: postRow.excerpt,
      content: postRow.content,
      featuredImage: postRow.featuredImage,
      featuredImageAlt: postRow.featuredImageAlt,
      seoTitle: postRow.seoTitle,
      metaDescription: postRow.metaDescription,
      ogImage: postRow.ogImage,
      canonicalUrl: postRow.canonicalUrl,
      noindex: postRow.noindex,
      authorName: postRow.authorName,
      categoryId: postRow.categoryId,
      tags: Array.isArray(rawTags) ? rawTags : [],
      createdByEmail: actor?.email?.trim() || null,
      createdByName: actor?.name?.trim() || null,
    },
  });
}

// ─── Admin Write Operations ───────────────────────────────────────────────────

/**
 * Creates a new blog post (defaults to `DRAFT` status and `sr` locale).
 * Enforces Serbian slug generation, slug uniqueness, structured content validation,
 * and safe affiliate default configuration.
 */
export async function createBlogPost(
  input: CreateBlogPostInput,
  db: BlogDatabaseClient = prisma,
): Promise<BlogPostAdminDetail> {
  const title = assertSafeText(input.title ?? '', 'title').trim();
  if (!title) {
    throw new BlogContentValidationError('Article title is required.');
  }

  let excerpt = assertSafeText(input.excerpt ?? '', 'excerpt').trim();
  if (!excerpt && input.saveMode === 'autosave') {
    excerpt = extractExcerptFallback(input.content, title);
  }
  if (!excerpt) {
    throw new BlogContentValidationError('Article excerpt is required.');
  }

  const slug = resolveSlug(input.slug, title);
  const locale: BlogLocale = 'sr';

  const existing = await db.blogPost.findUnique({ where: { slug } });
  if (existing) {
    throw new BlogSlugConflictError(slug);
  }

  const serializedContent = serializeBlogContent(input.content);
  const dbStatus = toDbBlogStatus(input.status);
  const explicitPublishedAt = normalizeDate(input.publishedAt);
  const publishedAt =
    dbStatus === 'PUBLISHED'
      ? (explicitPublishedAt ?? new Date())
      : (explicitPublishedAt ?? null);

  const featuredImage = normalizeOptionalImageUrl(input.featuredImage, 'featuredImage') ?? null;
  const featuredImageAlt = normalizeOptionalString(input.featuredImageAlt, 'featuredImageAlt') ?? null;
  if (featuredImage && !featuredImageAlt) {
    throw new BlogContentValidationError(
      'featuredImageAlt is required when featuredImage is set.',
    );
  }

  const affiliatePlacement: AffiliatePlacement = validateAffiliatePlacement(
    input.affiliatePlacement,
  );
  const affiliateCtaEnabled = Boolean(input.affiliateCtaEnabled);
  const normalizedTags = normalizeBlogTags(input.tags);

  const relatedVehicleIds = deduplicateIds(input.relatedVehicleIds) ?? [];
  const relatedPostIds = deduplicateIds(input.relatedPostIds) ?? [];

  const created = await db.blogPost.create({
    data: {
      slug,
      locale,
      title,
      excerpt,
      content: serializedContent,
      featuredImage,
      featuredImageAlt,
      featuredImageR2Key:
        normalizeOptionalString(input.featuredImageR2Key, 'featuredImageR2Key') ??
        inferBlogR2KeyFromUrl(featuredImage),
      seoTitle: normalizeOptionalString(input.seoTitle, 'seoTitle') ?? null,
      metaDescription:
        normalizeOptionalString(input.metaDescription, 'metaDescription') ?? null,
      ogImage: normalizeOptionalImageUrl(input.ogImage, 'ogImage') ?? null,
      canonicalUrl: normalizeOptionalCanonicalUrl(input.canonicalUrl) ?? null,
      noindex: Boolean(input.noindex),
      authorName:
        normalizeOptionalString(input.authorName, 'authorName') ?? 'Moj Auto Diler',
      categoryId: input.categoryId?.trim() || null,
      tags: normalizedTags,
      status: dbStatus,
      publishedAt,
      relatedBrand: normalizeOptionalString(input.relatedBrand, 'relatedBrand') ?? null,
      relatedModel: normalizeOptionalString(input.relatedModel, 'relatedModel') ?? null,
      affiliateCtaEnabled,
      affiliatePlacement,
      affiliateLabel:
        normalizeOptionalString(input.affiliateLabel, 'affiliateLabel') ?? null,
      ...(relatedVehicleIds.length > 0
        ? {
            relatedVehicles: {
              create: relatedVehicleIds.map((vehicleId, idx) => ({
                vehicleId,
                sortOrder: idx,
              })),
            },
          }
        : {}),
      ...(relatedPostIds.length > 0
        ? {
            relatedFrom: {
              create: relatedPostIds.map((relatedPostId, idx) => ({
                relatedPostId,
                sortOrder: idx,
              })),
            },
          }
        : {}),
    },
    include: {
      category: true,
      relatedVehicles: { orderBy: { sortOrder: 'asc' } },
      relatedFrom: { orderBy: { sortOrder: 'asc' } },
    },
  });

  if (input.saveMode !== 'autosave') {
    const now = new Date();
    const initialAction =
      dbStatus === 'PUBLISHED'
        ? (publishedAt && publishedAt > now ? 'schedule' : 'publish')
        : 'create';
    await recordRevisionSnapshot(created, initialAction, input.actor, db);
  }

  return toAdminDetail(created);
}

/**
 * Updates an existing blog post by ID.
 * - For currently live (`PUBLISHED` and `publishedAt <= now`) articles, `working_draft`
 *   and `autosave` modes store edits safely in `workingDraft` without modifying live columns.
 * - `publish_draft` or manual live updates promote changes to live columns, clear `workingDraft`,
 *   and record a new revision snapshot.
 */
export async function updateBlogPost(
  id: string,
  input: UpdateBlogPostInput,
  db: BlogDatabaseClient = prisma,
): Promise<BlogPostAdminDetail> {
  const existing = await db.blogPost.findUnique({
    where: { id },
    include: {
      category: true,
      relatedVehicles: { orderBy: { sortOrder: 'asc' } },
      relatedFrom: { orderBy: { sortOrder: 'asc' } },
    },
  });

  if (!existing) {
    throw new BlogNotFoundError(`Blog post "${id}" not found.`);
  }

  const now = new Date();
  const isCurrentlyLive =
    existing.status === 'PUBLISHED' &&
    Boolean(existing.publishedAt && existing.publishedAt <= now);

  const existingDraft = parseWorkingDraft(
    (existing as { workingDraft?: unknown }).workingDraft,
    (existing as { workingDraftUpdatedAt?: Date | null }).workingDraftUpdatedAt,
  );
  const existingTags = Array.isArray((existing as { tags?: string[] }).tags)
    ? (existing as { tags: string[] }).tags
    : [];

  // ── Working-draft branch for already-live published articles ────────────────
  if (
    isCurrentlyLive &&
    (input.saveMode === 'working_draft' || input.saveMode === 'autosave')
  ) {
    const draftTitle =
      input.title !== undefined
        ? assertSafeText(input.title, 'title').trim()
        : (existingDraft?.title ?? existing.title);
    if (!draftTitle) {
      throw new BlogContentValidationError('Article title cannot be empty.');
    }

    let draftExcerpt =
      input.excerpt !== undefined
        ? assertSafeText(input.excerpt, 'excerpt').trim()
        : (existingDraft?.excerpt ?? existing.excerpt);
    if (!draftExcerpt && input.saveMode === 'autosave') {
      draftExcerpt = extractExcerptFallback(input.content, draftTitle);
    }
    if (!draftExcerpt) {
      throw new BlogContentValidationError('Article excerpt cannot be empty.');
    }

    let draftSlug = existingDraft?.slug ?? existing.slug;
    if (input.slug !== undefined) {
      draftSlug = resolveSlug(input.slug, draftTitle);
      if (draftSlug !== existing.slug) {
        const conflict = await db.blogPost.findUnique({ where: { slug: draftSlug } });
        if (conflict && conflict.id !== id) {
          throw new BlogSlugConflictError(draftSlug);
        }
      }
    }

    const draftContentDoc =
      input.content !== undefined
        ? parseBlogContent(serializeBlogContent(input.content), { fallbackOnCorrupt: true })
        : (existingDraft?.content ?? parseBlogContent(existing.content, { fallbackOnCorrupt: true }));

    const draftFeaturedImage =
      input.featuredImage !== undefined
        ? (normalizeOptionalImageUrl(input.featuredImage, 'featuredImage') ?? null)
        : (existingDraft?.featuredImage ?? existing.featuredImage);

    const draftFeaturedImageAlt =
      input.featuredImageAlt !== undefined
        ? (normalizeOptionalString(input.featuredImageAlt, 'featuredImageAlt') ?? null)
        : (existingDraft?.featuredImageAlt ?? existing.featuredImageAlt);

    if (draftFeaturedImage && !draftFeaturedImageAlt && input.saveMode !== 'autosave') {
      throw new BlogContentValidationError(
        'featuredImageAlt is required when featuredImage is set.',
      );
    }

    const draftUpdatedAt = new Date();
    const workingDraftPayload: BlogWorkingDraft = {
      title: draftTitle,
      slug: draftSlug,
      excerpt: draftExcerpt,
      content: draftContentDoc,
      featuredImage: draftFeaturedImage,
      featuredImageAlt: draftFeaturedImageAlt,
      featuredImageR2Key:
        input.featuredImageR2Key !== undefined
          ? (normalizeOptionalString(input.featuredImageR2Key, 'featuredImageR2Key') ?? null)
          : (existingDraft?.featuredImageR2Key ?? existing.featuredImageR2Key ?? null),
      seoTitle:
        input.seoTitle !== undefined
          ? (normalizeOptionalString(input.seoTitle, 'seoTitle') ?? null)
          : (existingDraft?.seoTitle ?? existing.seoTitle ?? null),
      metaDescription:
        input.metaDescription !== undefined
          ? (normalizeOptionalString(input.metaDescription, 'metaDescription') ?? null)
          : (existingDraft?.metaDescription ?? existing.metaDescription ?? null),
      ogImage:
        input.ogImage !== undefined
          ? (normalizeOptionalImageUrl(input.ogImage, 'ogImage') ?? null)
          : (existingDraft?.ogImage ?? existing.ogImage ?? null),
      canonicalUrl:
        input.canonicalUrl !== undefined
          ? (normalizeOptionalCanonicalUrl(input.canonicalUrl) ?? null)
          : (existingDraft?.canonicalUrl ?? existing.canonicalUrl ?? null),
      noindex:
        input.noindex !== undefined
          ? Boolean(input.noindex)
          : (existingDraft?.noindex ?? existing.noindex),
      authorName:
        input.authorName !== undefined
          ? (normalizeOptionalString(input.authorName, 'authorName') ?? 'Moj Auto Diler')
          : (existingDraft?.authorName ?? existing.authorName),
      categoryId:
        input.categoryId !== undefined
          ? (input.categoryId?.trim() || null)
          : (existingDraft?.categoryId ?? existing.categoryId ?? null),
      tags:
        input.tags !== undefined
          ? normalizeBlogTags(input.tags)
          : (existingDraft?.tags ?? existingTags),
      updatedAt: draftUpdatedAt.toISOString(),
    };

    const updatedWithDraft = await db.blogPost.update({
      where: { id },
      data: {
        workingDraft: workingDraftPayload as unknown as Prisma.InputJsonValue,
        workingDraftUpdatedAt: draftUpdatedAt,
      },
      include: {
        category: true,
        relatedVehicles: { orderBy: { sortOrder: 'asc' } },
        relatedFrom: { orderBy: { sortOrder: 'asc' } },
      },
    });

    return toAdminDetail(updatedWithDraft);
  }

  // ── Standard / live update branch ───────────────────────────────────────────
  const promoteDraft =
    input.saveMode === 'publish_draft' ? existingDraft : null;

  const nextTitle =
    input.title !== undefined
      ? assertSafeText(input.title, 'title').trim()
      : (promoteDraft?.title ?? existing.title);
  if (!nextTitle) {
    throw new BlogContentValidationError('Article title cannot be empty.');
  }

  let nextExcerpt =
    input.excerpt !== undefined
      ? assertSafeText(input.excerpt, 'excerpt').trim()
      : (promoteDraft?.excerpt ?? existing.excerpt);
  if (!nextExcerpt && input.saveMode === 'autosave') {
    nextExcerpt = extractExcerptFallback(input.content, nextTitle);
  }
  if (!nextExcerpt) {
    throw new BlogContentValidationError('Article excerpt cannot be empty.');
  }

  const desiredSlugInput =
    input.slug !== undefined
      ? input.slug
      : promoteDraft && promoteDraft.slug !== existing.slug
        ? promoteDraft.slug
        : undefined;
  let nextSlug = existing.slug;
  if (desiredSlugInput !== undefined) {
    nextSlug = resolveSlug(desiredSlugInput, nextTitle);
    if (nextSlug !== existing.slug) {
      const conflict = await db.blogPost.findUnique({ where: { slug: nextSlug } });
      if (conflict && conflict.id !== id) {
        throw new BlogSlugConflictError(nextSlug);
      }
    }
  }

  const nextContent =
    input.content !== undefined
      ? serializeBlogContent(input.content)
      : promoteDraft
        ? serializeBlogContent(promoteDraft.content)
        : existing.content;

  const nextStatus =
    input.status !== undefined ? toDbBlogStatus(input.status) : existing.status;

  const isTransitioningToPublished =
    nextStatus === 'PUBLISHED' && existing.status !== 'PUBLISHED';
  const isTransitioningOutOfPublished =
    nextStatus !== 'PUBLISHED' && existing.status === 'PUBLISHED';

  const nextNoindex =
    input.noindex !== undefined
      ? Boolean(input.noindex)
      : isTransitioningToPublished
        ? false
        : isTransitioningOutOfPublished
          ? true
          : (promoteDraft?.noindex ?? existing.noindex);

  let nextPublishedAt = existing.publishedAt;
  if (input.publishedAt !== undefined) {
    nextPublishedAt = normalizeDate(input.publishedAt) ?? null;
  } else if (nextStatus === 'PUBLISHED' && !existing.publishedAt) {
    nextPublishedAt = new Date();
  }

  const nextFeaturedImage =
    input.featuredImage !== undefined
      ? (normalizeOptionalImageUrl(input.featuredImage, 'featuredImage') ?? null)
      : promoteDraft
        ? (normalizeOptionalImageUrl(promoteDraft.featuredImage, 'featuredImage') ?? null)
        : existing.featuredImage;

  const nextFeaturedImageAlt =
    input.featuredImageAlt !== undefined
      ? (normalizeOptionalString(input.featuredImageAlt, 'featuredImageAlt') ?? null)
      : promoteDraft
        ? (normalizeOptionalString(promoteDraft.featuredImageAlt, 'featuredImageAlt') ?? null)
        : existing.featuredImageAlt;

  if (nextFeaturedImage && !nextFeaturedImageAlt && input.saveMode !== 'autosave') {
    throw new BlogContentValidationError(
      'featuredImageAlt is required when featuredImage is set.',
    );
  }

  const nextAffiliatePlacement =
    input.affiliatePlacement !== undefined
      ? validateAffiliatePlacement(input.affiliatePlacement)
      : validateAffiliatePlacement(existing.affiliatePlacement);

  const nextTags =
    input.tags !== undefined
      ? normalizeBlogTags(input.tags)
      : promoteDraft
        ? normalizeBlogTags(promoteDraft.tags)
        : undefined;

  const relatedVehicleIds = deduplicateIds(input.relatedVehicleIds);
  const relatedPostIds = deduplicateIds(input.relatedPostIds, id);
  const shouldClearWorkingDraft =
    input.saveMode === 'publish_draft' ||
    Boolean(existingDraft) ||
    isTransitioningOutOfPublished;

  const nextSeoTitle =
    input.seoTitle !== undefined
      ? (normalizeOptionalString(input.seoTitle, 'seoTitle') ?? null)
      : promoteDraft
        ? (normalizeOptionalString(promoteDraft.seoTitle, 'seoTitle') ?? null)
        : undefined;
  const nextMetaDescription =
    input.metaDescription !== undefined
      ? (normalizeOptionalString(input.metaDescription, 'metaDescription') ?? null)
      : promoteDraft
        ? (normalizeOptionalString(promoteDraft.metaDescription, 'metaDescription') ?? null)
        : undefined;
  const nextOgImage =
    input.ogImage !== undefined
      ? (normalizeOptionalImageUrl(input.ogImage, 'ogImage') ?? null)
      : promoteDraft
        ? (normalizeOptionalImageUrl(promoteDraft.ogImage, 'ogImage') ?? null)
        : undefined;
  const nextCanonicalUrl =
    input.canonicalUrl !== undefined
      ? (normalizeOptionalCanonicalUrl(input.canonicalUrl) ?? null)
      : promoteDraft
        ? (normalizeOptionalCanonicalUrl(promoteDraft.canonicalUrl) ?? null)
        : undefined;
  const nextAuthorName =
    input.authorName !== undefined
      ? (normalizeOptionalString(input.authorName, 'authorName') ?? 'Moj Auto Diler')
      : promoteDraft
        ? (normalizeOptionalString(promoteDraft.authorName, 'authorName') ?? 'Moj Auto Diler')
        : undefined;
  const nextCategoryId =
    input.categoryId !== undefined
      ? (input.categoryId?.trim() || null)
      : promoteDraft
        ? (promoteDraft.categoryId?.trim() || null)
        : undefined;
  const nextFeaturedImageR2Key =
    input.featuredImageR2Key !== undefined
      ? (normalizeOptionalString(input.featuredImageR2Key, 'featuredImageR2Key') ?? null)
      : promoteDraft
        ? (normalizeOptionalString(promoteDraft.featuredImageR2Key, 'featuredImageR2Key') ?? null)
        : undefined;

  const updated = await db.blogPost.update({
    where: { id },
    data: {
      slug: nextSlug,
      title: nextTitle,
      excerpt: nextExcerpt,
      content: nextContent,
      featuredImage: nextFeaturedImage,
      featuredImageAlt: nextFeaturedImageAlt,
      ...(nextFeaturedImageR2Key !== undefined
        ? { featuredImageR2Key: nextFeaturedImageR2Key }
        : {}),
      ...(nextSeoTitle !== undefined ? { seoTitle: nextSeoTitle } : {}),
      ...(nextMetaDescription !== undefined
        ? { metaDescription: nextMetaDescription }
        : {}),
      ...(nextOgImage !== undefined ? { ogImage: nextOgImage } : {}),
      ...(nextCanonicalUrl !== undefined ? { canonicalUrl: nextCanonicalUrl } : {}),
      noindex: nextNoindex,
      ...(nextAuthorName !== undefined ? { authorName: nextAuthorName } : {}),
      ...(nextCategoryId !== undefined ? { categoryId: nextCategoryId } : {}),
      ...(nextTags !== undefined ? { tags: nextTags } : {}),
      ...(shouldClearWorkingDraft
        ? { workingDraft: Prisma.DbNull, workingDraftUpdatedAt: null }
        : {}),
      status: nextStatus,
      publishedAt: nextPublishedAt,
      ...(input.relatedBrand !== undefined
        ? {
            relatedBrand:
              normalizeOptionalString(input.relatedBrand, 'relatedBrand') ?? null,
          }
        : {}),
      ...(input.relatedModel !== undefined
        ? {
            relatedModel:
              normalizeOptionalString(input.relatedModel, 'relatedModel') ?? null,
          }
        : {}),
      ...(input.affiliateCtaEnabled !== undefined
        ? { affiliateCtaEnabled: Boolean(input.affiliateCtaEnabled) }
        : {}),
      affiliatePlacement: nextAffiliatePlacement,
      ...(input.affiliateLabel !== undefined
        ? {
            affiliateLabel:
              normalizeOptionalString(input.affiliateLabel, 'affiliateLabel') ??
              null,
          }
        : {}),
      ...(relatedVehicleIds !== undefined
        ? {
            relatedVehicles: {
              deleteMany: {},
              create: relatedVehicleIds.map((vehicleId, idx) => ({
                vehicleId,
                sortOrder: idx,
              })),
            },
          }
        : {}),
      ...(relatedPostIds !== undefined
        ? {
            relatedFrom: {
              deleteMany: {},
              create: relatedPostIds.map((relatedPostId, idx) => ({
                relatedPostId,
                sortOrder: idx,
              })),
            },
          }
        : {}),
    },
    include: {
      category: true,
      relatedVehicles: { orderBy: { sortOrder: 'asc' } },
      relatedFrom: { orderBy: { sortOrder: 'asc' } },
    },
  });

  if (input.saveMode !== 'autosave') {
    let revisionAction = 'save';
    if (input.saveMode === 'publish_draft') {
      revisionAction = 'publish_draft';
    } else if (isTransitioningToPublished) {
      revisionAction = nextPublishedAt && nextPublishedAt > now ? 'schedule' : 'publish';
    } else if (nextStatus === 'PUBLISHED' && nextPublishedAt && nextPublishedAt > now) {
      revisionAction = 'schedule';
    } else if (isTransitioningOutOfPublished) {
      revisionAction = nextStatus === 'ARCHIVED' ? 'archive' : 'unpublish';
    }
    await recordRevisionSnapshot(updated, revisionAction, input.actor, db);
  }

  return toAdminDetail(updated);
}

/**
 * Discards the unpublished working draft for a published article without altering live content.
 */
export async function discardBlogWorkingDraft(
  id: string,
  db: BlogDatabaseClient = prisma,
): Promise<BlogPostAdminDetail> {
  const existing = await db.blogPost.findUnique({ where: { id } });
  if (!existing) {
    throw new BlogNotFoundError(`Blog post "${id}" not found.`);
  }

  const updated = await db.blogPost.update({
    where: { id },
    data: {
      workingDraft: Prisma.DbNull,
      workingDraftUpdatedAt: null,
    },
    include: {
      category: true,
      relatedVehicles: { orderBy: { sortOrder: 'asc' } },
      relatedFrom: { orderBy: { sortOrder: 'asc' } },
    },
  });

  return toAdminDetail(updated);
}

/**
 * Safely archives a blog post without destructive deletion.
 */
export async function archiveBlogPost(
  id: string,
  db: BlogDatabaseClient = prisma,
): Promise<BlogPostAdminDetail> {
  return updateBlogPost(id, { status: 'archived' }, db);
}

/**
 * Replaces the ordered list of vehicles linked to a blog post.
 */
export async function setBlogPostRelatedVehicles(
  postId: string,
  vehicleIds: string[],
  db: BlogDatabaseClient = prisma,
): Promise<void> {
  const cleanIds = deduplicateIds(vehicleIds) ?? [];
  await db.$transaction([
    db.blogPostVehicle.deleteMany({ where: { postId } }),
    ...(cleanIds.length > 0
      ? [
          db.blogPostVehicle.createMany({
            data: cleanIds.map((vehicleId, idx) => ({
              postId,
              vehicleId,
              sortOrder: idx,
            })),
          }),
        ]
      : []),
  ]);
}

/**
 * Replaces the ordered list of manually related blog posts.
 */
export async function setBlogPostRelatedPosts(
  sourcePostId: string,
  relatedPostIds: string[],
  db: BlogDatabaseClient = prisma,
): Promise<void> {
  const cleanIds = deduplicateIds(relatedPostIds, sourcePostId) ?? [];
  await db.$transaction([
    db.blogPostRelation.deleteMany({ where: { sourcePostId } }),
    ...(cleanIds.length > 0
      ? [
          db.blogPostRelation.createMany({
            data: cleanIds.map((relatedPostId, idx) => ({
              sourcePostId,
              relatedPostId,
              sortOrder: idx,
            })),
          }),
        ]
      : []),
  ]);
}

// ─── Admin Read Operations ────────────────────────────────────────────────────

export async function getBlogPostByIdForAdmin(
  id: string,
  db: BlogDatabaseClient = prisma,
): Promise<BlogPostAdminDetail | null> {
  const row = await db.blogPost.findUnique({
    where: { id },
    include: {
      category: true,
      relatedVehicles: { orderBy: { sortOrder: 'asc' } },
      relatedFrom: { orderBy: { sortOrder: 'asc' } },
      ...(db.blogPostRevision ? { _count: { select: { revisions: true } } } : {}),
    },
  });
  return row ? toAdminDetail(row) : null;
}

export async function listBlogPostsForAdmin(
  options: BlogPostAdminListOptions = {},
  db: BlogDatabaseClient = prisma,
): Promise<PaginatedBlogResult<BlogPostAdminSummary>> {
  const { page, pageSize, skip, take } = normalizePagination(
    options.page,
    options.pageSize,
  );
  const search = options.search?.trim();
  const now = new Date();

  let statusWhere: Record<string, unknown> = {};
  if (options.editorialStatus === 'draft') {
    statusWhere = { status: 'DRAFT' };
  } else if (options.editorialStatus === 'archived') {
    statusWhere = { status: 'ARCHIVED' };
  } else if (options.editorialStatus === 'scheduled') {
    statusWhere = { status: 'PUBLISHED', publishedAt: { gt: now } };
  } else if (options.editorialStatus === 'published') {
    statusWhere = {
      status: 'PUBLISHED',
      OR: [{ publishedAt: null }, { publishedAt: { lte: now } }],
    };
  } else if (options.status) {
    statusWhere = { status: toDbBlogStatus(options.status) };
  }

  const authorFilter = options.authorName?.trim();
  const andClauses: Record<string, unknown>[] = [];
  if (Object.keys(statusWhere).length > 0) {
    andClauses.push(statusWhere);
  }
  if (options.categoryId) {
    andClauses.push({ categoryId: options.categoryId });
  }
  if (authorFilter) {
    andClauses.push({ authorName: { equals: authorFilter, mode: 'insensitive' as const } });
  }
  if (search) {
    andClauses.push({
      OR: [
        { title: { contains: search, mode: 'insensitive' as const } },
        { slug: { contains: search, mode: 'insensitive' as const } },
        { excerpt: { contains: search, mode: 'insensitive' as const } },
      ],
    });
  }

  const hasStatusOr = 'OR' in statusWhere;
  const where: Record<string, unknown> =
    hasStatusOr && search
      ? { AND: andClauses }
      : Object.assign({}, ...andClauses);

  const [rows, total] = await Promise.all([
    db.blogPost.findMany({
      where,
      orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
      skip,
      take,
      include: { category: true },
    }),
    db.blogPost.count({ where }),
  ]);

  return {
    items: rows.map(toAdminSummary),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

// ─── Revisions Management ─────────────────────────────────────────────────────

export async function listBlogPostRevisions(
  postId: string,
  db: BlogDatabaseClient = prisma,
): Promise<BlogPostRevisionItem[]> {
  if (!db.blogPostRevision) return [];
  const rows = await db.blogPostRevision.findMany({
    where: { postId },
    orderBy: [{ revisionNumber: 'desc' }, { createdAt: 'desc' }],
    take: 50,
  });
  return rows.map(toAppBlogRevision);
}

export async function restoreBlogPostRevision(
  postId: string,
  revisionId: string,
  options: { readonly mode?: 'working_draft' | 'live'; readonly actor?: BlogActorInfo } = {},
  db: BlogDatabaseClient = prisma,
): Promise<BlogPostAdminDetail> {
  if (!db.blogPostRevision) {
    throw new Error('BlogPostRevision model is not available.');
  }
  const [post, revision] = await Promise.all([
    db.blogPost.findUnique({ where: { id: postId } }),
    db.blogPostRevision.findFirst({ where: { id: revisionId, postId } }),
  ]);
  if (!post || !revision) {
    throw new BlogNotFoundError('Tražena revizija ili članak nije pronađen.');
  }

  const now = new Date();
  const isCurrentlyLive =
    post.status === 'PUBLISHED' && Boolean(post.publishedAt && post.publishedAt <= now);

  let targetSlug = revision.slug;
  if (targetSlug !== post.slug) {
    const conflict = await db.blogPost.findUnique({ where: { slug: targetSlug } });
    if (conflict && conflict.id !== postId) {
      targetSlug = post.slug;
    }
  }

  if (isCurrentlyLive && options.mode !== 'live') {
    const draftUpdatedAt = new Date();
    const restoredDraft: BlogWorkingDraft = {
      title: revision.title,
      slug: targetSlug,
      excerpt: revision.excerpt,
      content: parseBlogContent(revision.content, { fallbackOnCorrupt: true }),
      featuredImage: revision.featuredImage ?? null,
      featuredImageAlt: revision.featuredImageAlt ?? null,
      featuredImageR2Key: inferBlogR2KeyFromUrl(revision.featuredImage),
      seoTitle: revision.seoTitle ?? null,
      metaDescription: revision.metaDescription ?? null,
      ogImage: revision.ogImage ?? null,
      canonicalUrl: revision.canonicalUrl ?? null,
      noindex: revision.noindex,
      authorName: revision.authorName,
      categoryId: revision.categoryId ?? null,
      tags: Array.isArray(revision.tags) ? revision.tags : [],
      updatedAt: draftUpdatedAt.toISOString(),
    };

    const updated = await db.blogPost.update({
      where: { id: postId },
      data: {
        workingDraft: restoredDraft as unknown as Prisma.InputJsonValue,
        workingDraftUpdatedAt: draftUpdatedAt,
      },
      include: {
        category: true,
        relatedVehicles: { orderBy: { sortOrder: 'asc' } },
        relatedFrom: { orderBy: { sortOrder: 'asc' } },
        _count: { select: { revisions: true } },
      },
    });
    return toAdminDetail(updated);
  }

  const updated = await db.blogPost.update({
    where: { id: postId },
    data: {
      title: revision.title,
      slug: targetSlug,
      excerpt: revision.excerpt,
      content: revision.content,
      featuredImage: revision.featuredImage,
      featuredImageAlt: revision.featuredImageAlt,
      featuredImageR2Key: inferBlogR2KeyFromUrl(revision.featuredImage),
      seoTitle: revision.seoTitle,
      metaDescription: revision.metaDescription,
      ogImage: revision.ogImage,
      canonicalUrl: revision.canonicalUrl,
      noindex: isCurrentlyLive ? revision.noindex : post.noindex,
      authorName: revision.authorName,
      categoryId: revision.categoryId,
      tags: Array.isArray(revision.tags) ? revision.tags : [],
      workingDraft: Prisma.DbNull,
      workingDraftUpdatedAt: null,
    },
    include: {
      category: true,
      relatedVehicles: { orderBy: { sortOrder: 'asc' } },
      relatedFrom: { orderBy: { sortOrder: 'asc' } },
      _count: { select: { revisions: true } },
    },
  });

  await recordRevisionSnapshot(updated, 'restore', options.actor, db);
  return toAdminDetail(updated);
}

// ─── Public Read Operations (Strictly PUBLISHED + sr + publishedAt <= now) ────

/**
 * Fetches a single published Serbian blog post by slug for public rendering.
 * Returns `null` if the post does not exist, is `DRAFT` or `ARCHIVED`, has a
 * future `publishedAt`, or has a non-`sr` locale.
 *
 * Also resolves only active (`AVAILABLE`) related vehicles and published related posts.
 */
export async function getPublishedBlogPostBySlug(
  slug: string,
  db: BlogDatabaseClient = prisma,
  now: Date = new Date(),
): Promise<BlogPostPublicDetail | null> {
  const normalizedSlug = slug.trim().toLowerCase();
  if (!normalizedSlug) return null;
  if (db === prisma && !process.env.DATABASE_URL) return null;

  let row: PrismaPostWithPublicRelations | null = null;
  try {
    row = (await db.blogPost.findFirst({
      where: {
        slug: normalizedSlug,
        locale: 'sr',
        status: 'PUBLISHED',
        publishedAt: { not: null, lte: now },
      },
      include: {
        category: true,
        relatedVehicles: {
          orderBy: { sortOrder: 'asc' },
          include: {
            vehicle: {
              include: { dealer: true },
            },
          },
        },
        relatedFrom: {
          orderBy: { sortOrder: 'asc' },
          include: {
            relatedPost: {
              include: { category: true },
            },
          },
        },
      },
    })) as PrismaPostWithPublicRelations | null;
  } catch (err) {
    if (isMissingDatabaseOrTableError(err)) return null;
    throw err;
  }

  if (!row || row.status !== 'PUBLISHED' || row.locale !== 'sr') {
    return null;
  }
  if (!row.publishedAt || row.publishedAt > now) {
    return null;
  }

  const manualVehicles = (row.relatedVehicles ?? [])
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((rv) => rv.vehicle);

  const relatedVehicles = await getRelatedAvailableVehiclesForPost(
    {
      postId: row.id,
      manualVehicles,
      relatedBrand: row.relatedBrand,
      relatedModel: row.relatedModel,
      limit: 4,
    },
    db,
  );

  const relatedPosts = (row.relatedFrom ?? [])
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((r) => r.relatedPost)
    .filter(
      (p) =>
        p &&
        p.status === 'PUBLISHED' &&
        p.locale === 'sr' &&
        p.publishedAt !== null &&
        p.publishedAt <= now,
    )
    .map(toRelatedPostSummary);

  const summary = toPublicSummary(row);

  return {
    ...summary,
    content: parseBlogContent(row.content, { fallbackOnCorrupt: true }),
    seoTitle: row.seoTitle ?? null,
    metaDescription: row.metaDescription ?? null,
    ogImage: sanitizeBlogImageUrl(row.ogImage),
    canonicalUrl: row.canonicalUrl ?? null,
    noindex: row.noindex,
    relatedBrand: row.relatedBrand ?? null,
    relatedModel: row.relatedModel ?? null,
    affiliateCtaEnabled: row.affiliateCtaEnabled,
    affiliatePlacement: validateAffiliatePlacement(row.affiliatePlacement),
    affiliateLabel: row.affiliateLabel ?? null,
    relatedVehicles,
    relatedPosts,
  };
}

/**
 * Lists published Serbian blog posts with server-side pagination and optional
 * category slug filtering. Never returns `DRAFT` or `ARCHIVED` posts.
 */
export async function listPublishedBlogPosts(
  options: BlogPostPublicListOptions = {},
  db: BlogDatabaseClient = prisma,
  now: Date = new Date(),
): Promise<PaginatedBlogResult<BlogPostPublicSummary>> {
  const { page, pageSize, skip, take } = normalizePagination(
    options.page,
    options.pageSize,
  );
  const categorySlug = options.categorySlug?.trim().toLowerCase();

  const where = {
    locale: 'sr',
    status: 'PUBLISHED' as const,
    publishedAt: { not: null, lte: now },
    ...(categorySlug ? { category: { slug: categorySlug } } : {}),
  };

  if (db === prisma && !process.env.DATABASE_URL) {
    return { items: [], total: 0, page, pageSize, totalPages: 1 };
  }

  let rows: Array<PrismaBlogPost & { category?: PrismaBlogCategory | null }> = [];
  let total = 0;
  try {
    [rows, total] = await Promise.all([
      db.blogPost.findMany({
        where,
        orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
        skip,
        take,
        include: { category: true },
      }),
      db.blogPost.count({ where }),
    ]);
  } catch (err) {
    if (isMissingDatabaseOrTableError(err)) {
      return { items: [], total: 0, page, pageSize, totalPages: 1 };
    }
    throw err;
  }

  const safeRows = rows.filter(
    (r) =>
      r.status === 'PUBLISHED' &&
      r.locale === 'sr' &&
      r.publishedAt !== null &&
      r.publishedAt <= now,
  );

  return {
    items: safeRows.map(toPublicSummary),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

/**
 * Lists all blog categories ordered alphabetically by name.
 */
export async function listBlogCategories(
  db: BlogDatabaseClient = prisma,
): Promise<BlogCategory[]> {
  if (db === prisma && !process.env.DATABASE_URL) return [];
  try {
    const rows = await db.blogCategory.findMany({
      orderBy: { name: 'asc' },
    });
    return rows.map(toAppBlogCategory);
  } catch (err) {
    if (isMissingDatabaseOrTableError(err)) return [];
    throw err;
  }
}

/**
 * Creates or updates a blog category using a Serbian slug.
 */
export async function upsertBlogCategory(
  input: { name: string; slug?: string; description?: string | null },
  db: BlogDatabaseClient = prisma,
): Promise<BlogCategory> {
  const name = assertSafeText(input.name ?? '', 'category.name').trim();
  if (!name) {
    throw new BlogContentValidationError('Category name is required.');
  }
  const slug = resolveSlug(input.slug, name);
  const description =
    normalizeOptionalString(input.description, 'category.description') ?? null;

  const row = await db.blogCategory.upsert({
    where: { slug },
    create: { slug, name, description },
    update: { name, description },
  });

  return toAppBlogCategory(row);
}

export async function updateBlogCategory(
  id: string,
  input: { name?: string; slug?: string; description?: string | null },
  db: BlogDatabaseClient = prisma,
): Promise<BlogCategory> {
  const existing = await db.blogCategory.findUnique({ where: { id } });
  if (!existing) {
    throw new BlogNotFoundError('Kategorija nije pronađena.');
  }

  const nextName =
    input.name !== undefined
      ? assertSafeText(input.name, 'category.name').trim()
      : existing.name;
  if (!nextName) {
    throw new BlogContentValidationError('Naziv kategorije je obavezan.');
  }

  const nextSlug =
    input.slug !== undefined ? resolveSlug(input.slug, nextName) : existing.slug;
  if (nextSlug !== existing.slug) {
    const conflict = await db.blogCategory.findUnique({ where: { slug: nextSlug } });
    if (conflict && conflict.id !== id) {
      throw new BlogSlugConflictError(nextSlug);
    }
  }

  const nextDescription =
    input.description !== undefined
      ? (normalizeOptionalString(input.description, 'category.description') ?? null)
      : existing.description;

  const updated = await db.blogCategory.update({
    where: { id },
    data: {
      name: nextName,
      slug: nextSlug,
      description: nextDescription,
    },
  });

  return toAppBlogCategory(updated);
}

export async function deleteBlogCategory(
  id: string,
  db: BlogDatabaseClient = prisma,
): Promise<{ deletedId: string }> {
  const existing = await db.blogCategory.findUnique({ where: { id } });
  if (!existing) {
    throw new BlogNotFoundError('Kategorija nije pronađena.');
  }

  await db.blogPost.updateMany({
    where: { categoryId: id },
    data: { categoryId: null },
  });
  await db.blogCategory.delete({ where: { id } });
  return { deletedId: id };
}

export async function listBlogTags(
  db: BlogDatabaseClient = prisma,
): Promise<BlogTagSummary[]> {
  if (db === prisma && !process.env.DATABASE_URL) return [];
  try {
    const rows = await db.blogPost.findMany({
      select: { tags: true },
    });
    const map = new Map<string, { name: string; count: number }>();
    for (const row of rows) {
      const tags = Array.isArray((row as { tags?: string[] }).tags)
        ? (row as { tags: string[] }).tags
        : [];
      const seenInPost = new Set<string>();
      for (const rawTag of tags) {
        const clean = rawTag.trim();
        if (!clean) continue;
        const key = clean.toLowerCase();
        if (seenInPost.has(key)) continue;
        seenInPost.add(key);
        const existing = map.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          map.set(key, { name: clean, count: 1 });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.name.localeCompare(b.name, 'sr-Latn-RS'),
    );
  } catch (err) {
    if (isMissingDatabaseOrTableError(err)) return [];
    throw err;
  }
}

export async function renameBlogTag(
  oldTag: string,
  newTag: string,
  db: BlogDatabaseClient = prisma,
): Promise<{ updatedCount: number }> {
  const cleanOld = assertSafeText(oldTag, 'oldTag').trim();
  const cleanNew = assertSafeText(newTag, 'newTag').trim();
  if (!cleanOld || !cleanNew) {
    throw new BlogContentValidationError('Stari i novi naziv taga su obavezni.');
  }

  const rows = await db.blogPost.findMany({
    select: { id: true, tags: true },
  });

  const oldKey = cleanOld.toLowerCase();
  let updatedCount = 0;
  for (const row of rows) {
    const currentTags = Array.isArray((row as { tags?: string[] }).tags)
      ? (row as { tags: string[] }).tags
      : [];
    if (!currentTags.some((t) => t.trim().toLowerCase() === oldKey)) continue;

    const replaced = normalizeBlogTags(
      currentTags.map((t) => (t.trim().toLowerCase() === oldKey ? cleanNew : t)),
    );
    await db.blogPost.update({
      where: { id: row.id },
      data: { tags: replaced },
    });
    updatedCount += 1;
  }

  return { updatedCount };
}

export async function deleteBlogTag(
  tag: string,
  db: BlogDatabaseClient = prisma,
): Promise<{ updatedCount: number }> {
  const cleanTag = assertSafeText(tag, 'tag').trim();
  if (!cleanTag) {
    throw new BlogContentValidationError('Naziv taga je obavezan.');
  }

  const rows = await db.blogPost.findMany({
    select: { id: true, tags: true },
  });

  const targetKey = cleanTag.toLowerCase();
  let updatedCount = 0;
  for (const row of rows) {
    const currentTags = Array.isArray((row as { tags?: string[] }).tags)
      ? (row as { tags: string[] }).tags
      : [];
    if (!currentTags.some((t) => t.trim().toLowerCase() === targetKey)) continue;

    const filtered = currentTags.filter((t) => t.trim().toLowerCase() !== targetKey);
    await db.blogPost.update({
      where: { id: row.id },
      data: { tags: filtered },
    });
    updatedCount += 1;
  }

  return { updatedCount };
}

/**
 * Returns published, indexable (`noindex: false`) Serbian blog slugs and
 * modification timestamps for future sitemap integration.
 */
export async function getPublishedBlogSlugsForSitemap(
  db: BlogDatabaseClient = prisma,
  now: Date = new Date(),
  options?: { readonly throwOnError?: boolean },
): Promise<Array<{ slug: string; updatedAt: Date; publishedAt: Date; featuredImage: string | null }>> {
  if (db === prisma && !process.env.DATABASE_URL) {
    if (options?.throwOnError) {
      throw new Error('DATABASE_URL is not configured for blog sitemap generation.');
    }
    return [];
  }
  try {
    const rows = await db.blogPost.findMany({
      where: {
        locale: 'sr',
        status: 'PUBLISHED',
        noindex: false,
        publishedAt: { not: null, lte: now },
      },
      select: {
        slug: true,
        updatedAt: true,
        publishedAt: true,
        featuredImage: true,
      },
      orderBy: { publishedAt: 'desc' },
    });

    return rows
      .filter((r): r is { slug: string; updatedAt: Date; publishedAt: Date; featuredImage: string | null } =>
        Boolean(r.publishedAt && r.publishedAt <= now),
      )
      .map((r) => ({
        slug: r.slug,
        updatedAt: r.updatedAt,
        publishedAt: r.publishedAt,
        featuredImage: sanitizeBlogImageUrl(r.featuredImage),
      }));
  } catch (err) {
    if (!options?.throwOnError && isMissingDatabaseOrTableError(err)) return [];
    throw err;
  }
}

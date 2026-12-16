/* eslint-disable @typescript-eslint/no-explicit-any */
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { NextRequest } from 'next/server';

import {
  hashPassword,
  isSupportedPasswordHash,
  MIN_PASSWORD_LENGTH,
  verifyPassword,
} from '../lib/password-hash';
import {
  ADMIN_COOKIE,
  canAccessBlog,
  canAccessFullAdmin,
  createSessionToken,
  isBlogAllowedAdminPagePath,
  isBlogAllowedApiPath,
  parseSessionToken,
  requireAdminApiAccess,
} from '../lib/admin-auth';
import {
  BELGRADE_TIME_ZONE,
  belgradeInputValueToUtcIso,
  formatBelgradeDateTime,
  utcIsoToBelgradeInputValue,
} from '../lib/blog-timezone';
import {
  computeBlogEditorialStatus,
  upsertBlogCategory,
  createBlogPost,
  deleteBlogCategory,
  deleteBlogTag,
  discardBlogWorkingDraft,
  getBlogPostByIdForAdmin,
  getPublishedBlogPostBySlug,
  getPublishedBlogSlugsForSitemap,
  listBlogPostRevisions,
  listBlogPostsForAdmin,
  listBlogTags,
  listPublishedBlogPosts,
  normalizeBlogTags,
  renameBlogTag,
  restoreBlogPostRevision,
  updateBlogCategory,
  updateBlogPost,
  type BlogDatabaseClient,
} from '../lib/db/blog';
import { handleAdminBlogGet } from '../app/api/admin/blog/route';
import { handleAdminLoginPost } from '../app/api/admin/auth/login/route';
import { handleAdminChangePasswordPost } from '../app/api/admin/auth/change-password/route';
import { handleAdminUploadPresignPost } from '../app/api/admin/upload/presign/route';
import { GET as vehiclesGet } from '../app/api/admin/vehicles/route';
import { GET as dealersGet } from '../app/api/admin/dealers/route';
import { GET as leadsGet } from '../app/api/admin/leads/route';
import { GET as settingsGet, PUT as settingsPut } from '../app/api/admin/settings/route';
import { POST as cleanupTempPost } from '../app/api/admin/media/cleanup-temp/route';
import { GET as proxyImageGet } from '../app/api/admin/proxy-image/route';
import type { BlogContentDocument } from '../types/blog';

const SAMPLE_CONTENT: BlogContentDocument = {
  version: 1,
  blocks: [
    {
      type: 'heading',
      level: 2,
      children: [{ type: 'text', text: 'Pregled stanja na tržištu polovnjaka' }],
    },
    {
      type: 'paragraph',
      children: [{ type: 'text', text: 'Praktičan vodič za kupce u Srbiji.' }],
    },
  ],
};

function makeRequest(
  url: string,
  options: { method?: string; cookie?: string; body?: unknown } = {},
): NextRequest {
  const headers = new Headers();
  if (options.cookie) headers.set('cookie', options.cookie);
  let body: string | undefined;
  if (options.body !== undefined) {
    headers.set('content-type', 'application/json');
    body = JSON.stringify(options.body);
  }
  return new NextRequest(url, {
    method: options.method ?? 'GET',
    headers,
    body,
  });
}

function createEditorialMockDb(): {
  db: BlogDatabaseClient;
  posts: Map<string, any>;
  revisions: Array<any>;
  categories: Map<string, any>;
} {
  let seq = 1;
  const nextId = (prefix: string) => `${prefix}-${seq++}`;
  const posts = new Map<string, any>();
  const categories = new Map<string, any>();
  const postVehicles: Array<any> = [];
  const postRelations: Array<any> = [];
  const revisions: Array<any> = [];

  function matchesCondition(row: any, cond: any): boolean {
    if (!cond || typeof cond !== 'object') return true;
    if (Array.isArray(cond.AND)) {
      if (!cond.AND.every((c: any) => matchesCondition(row, c))) return false;
    }
    if (Array.isArray(cond.OR)) {
      if (!cond.OR.some((c: any) => matchesCondition(row, c))) return false;
    }
    if (cond.id && row.id !== cond.id) return false;
    if (cond.slug && row.slug !== cond.slug) return false;
    if (cond.locale && row.locale !== cond.locale) return false;
    if (cond.status && row.status !== cond.status) return false;
    if (cond.noindex !== undefined && row.noindex !== cond.noindex) return false;
    if (cond.categoryId !== undefined && row.categoryId !== cond.categoryId) return false;
    if (cond.category?.slug) {
      const cat = row.categoryId ? categories.get(row.categoryId) : null;
      if (!cat || cat.slug !== cond.category.slug) return false;
    }
    if (cond.authorName?.equals) {
      if (row.authorName.toLowerCase() !== String(cond.authorName.equals).toLowerCase()) {
        return false;
      }
    }
    if (cond.publishedAt) {
      const p = cond.publishedAt;
      if (p.not === null && row.publishedAt === null) return false;
      if (p.lte && (!row.publishedAt || row.publishedAt > p.lte)) return false;
      if (p.gt && (!row.publishedAt || row.publishedAt <= p.gt)) return false;
    }
    if (cond.title?.contains && !row.title.toLowerCase().includes(String(cond.title.contains).toLowerCase())) {
      return false;
    }
    if (cond.excerpt?.contains && !row.excerpt.toLowerCase().includes(String(cond.excerpt.contains).toLowerCase())) {
      return false;
    }
    return true;
  }

  function hydrate(row: any, include?: any) {
    if (!row) return null;
    const out: any = { ...row };
    if (include?.category) {
      out.category = row.categoryId ? categories.get(row.categoryId) ?? null : null;
    }
    if (include?.relatedVehicles) {
      out.relatedVehicles = postVehicles.filter((pv) => pv.postId === row.id);
    }
    if (include?.relatedFrom) {
      out.relatedFrom = postRelations.filter((pr) => pr.sourcePostId === row.id);
    }
    if (include?._count?.select?.revisions) {
      out._count = {
        revisions: revisions.filter((r) => r.postId === row.id).length,
      };
    }
    return out;
  }

  function applySelect(row: any, select?: any) {
    if (!select) return row;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(select)) {
      if (v) out[k] = row[k];
    }
    return out;
  }

  const db: BlogDatabaseClient = {
    $transaction: async (fn: any) => fn(db),
    blogPost: {
      findUnique: async ({ where, include }: any) => {
        for (const p of posts.values()) {
          if (where.id && p.id === where.id) return hydrate(p, include);
          if (where.slug && p.slug === where.slug) return hydrate(p, include);
        }
        return null;
      },
      findFirst: async ({ where, include }: any) => {
        for (const p of posts.values()) {
          if (matchesCondition(p, where)) return hydrate(p, include);
        }
        return null;
      },
      findMany: async ({ where, include, select, skip = 0, take = 50, orderBy }: any) => {
        let rows = Array.from(posts.values()).filter((p) => matchesCondition(p, where));
        if (Array.isArray(orderBy) && orderBy[0]?.publishedAt === 'desc') {
          rows = rows.sort(
            (a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0),
          );
        } else {
          rows = rows.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
        }
        rows = rows.slice(skip, skip + take);
        if (select) return rows.map((r) => applySelect(r, select));
        return rows.map((r) => hydrate(r, include));
      },
      count: async ({ where }: any) =>
        Array.from(posts.values()).filter((p) => matchesCondition(p, where)).length,
      create: async ({ data, include }: any) => {
        const now = new Date();
        const row = {
          id: nextId('post'),
          title: data.title,
          slug: data.slug,
          excerpt: data.excerpt,
          content: data.content,
          featuredImage: data.featuredImage ?? null,
          featuredImageAlt: data.featuredImageAlt ?? null,
          featuredImageR2Key: data.featuredImageR2Key ?? null,
          status: data.status ?? 'DRAFT',
          locale: data.locale ?? 'sr',
          publishedAt: data.publishedAt ?? null,
          authorName: data.authorName ?? 'MojAutoDiler Redakcija',
          categoryId: data.categoryId ?? null,
          tags: Array.isArray(data.tags) ? data.tags : [],
          seoTitle: data.seoTitle ?? null,
          metaDescription: data.metaDescription ?? null,
          ogImage: data.ogImage ?? null,
          canonicalUrl: data.canonicalUrl ?? null,
          noindex: Boolean(data.noindex),
          relatedBrand: data.relatedBrand ?? null,
          relatedModel: data.relatedModel ?? null,
          affiliateCtaEnabled: Boolean(data.affiliateCtaEnabled),
          affiliatePlacement: data.affiliatePlacement ?? 'none',
          affiliateLabel: data.affiliateLabel ?? null,
          workingDraft: null,
          workingDraftUpdatedAt: null,
          createdAt: now,
          updatedAt: now,
        };
        posts.set(row.id, row);
        return hydrate(row, include);
      },
      update: async ({ where, data, include }: any) => {
        const existing = posts.get(where.id);
        if (!existing) throw new Error('Not found');
        const nextWorkingDraft =
          data.workingDraft !== undefined
            ? typeof data.workingDraft === 'object' &&
              data.workingDraft !== null &&
              'title' in data.workingDraft
              ? data.workingDraft
              : null
            : existing.workingDraft;
        const updated = {
          ...existing,
          ...data,
          workingDraft: nextWorkingDraft,
          updatedAt: new Date(Date.now() + 10),
        };
        posts.set(existing.id, updated);
        return hydrate(updated, include);
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const [id, p] of posts.entries()) {
          if (matchesCondition(p, where)) {
            posts.set(id, { ...p, ...data });
            count += 1;
          }
        }
        return { count };
      },
    } as any,
    blogCategory: {
      findUnique: async ({ where }: any) => {
        for (const c of categories.values()) {
          if (where.id && c.id === where.id) return c;
          if (where.slug && c.slug === where.slug) return c;
        }
        return null;
      },
      findMany: async () => Array.from(categories.values()),
      create: async ({ data }: any) => {
        const now = new Date();
        const row = {
          id: nextId('cat'),
          slug: data.slug,
          name: data.name,
          description: data.description ?? null,
          createdAt: now,
          updatedAt: now,
        };
        categories.set(row.id, row);
        return row;
      },
      update: async ({ where, data }: any) => {
        const c = categories.get(where.id);
        const updated = { ...c, ...data, updatedAt: new Date() };
        categories.set(where.id, updated);
        return updated;
      },
      delete: async ({ where }: any) => {
        const c = categories.get(where.id);
        categories.delete(where.id);
        return c;
      },
      upsert: async ({ where, create, update }: any) => {
        for (const c of categories.values()) {
          if (c.slug === where.slug) {
            const updated = { ...c, ...update, updatedAt: new Date() };
            categories.set(c.id, updated);
            return updated;
          }
        }
        const now = new Date();
        const created = {
          id: nextId('cat'),
          slug: create.slug,
          name: create.name,
          description: create.description ?? null,
          createdAt: now,
          updatedAt: now,
        };
        categories.set(created.id, created);
        return created;
      },
    } as any,
    blogPostVehicle: {
      findMany: async () => [],
      deleteMany: async () => ({ count: 0 }),
      createMany: async () => ({ count: 0 }),
    } as any,
    blogPostRelation: {
      deleteMany: async () => ({ count: 0 }),
      createMany: async () => ({ count: 0 }),
    } as any,
    vehicle: {
      findMany: async () => [],
    } as any,
    blogPostRevision: {
      findFirst: async ({ where, orderBy }: any) => {
        let rows = revisions.filter(
          (r) =>
            (!where.id || r.id === where.id) &&
            (!where.postId || r.postId === where.postId),
        );
        if (orderBy?.revisionNumber === 'desc') {
          rows = rows.sort((a, b) => b.revisionNumber - a.revisionNumber);
        }
        return rows[0] ?? null;
      },
      findMany: async ({ where, take = 50 }: any) =>
        revisions
          .filter((r) => r.postId === where.postId)
          .sort((a, b) => b.revisionNumber - a.revisionNumber)
          .slice(0, take),
      create: async ({ data }: any) => {
        const row = {
          id: nextId('rev'),
          ...data,
          createdAt: new Date(),
        };
        revisions.push(row);
        return row;
      },
    } as any,
  };

  return { db, posts, revisions, categories };
}

describe('Password Hashing (lib/password-hash)', () => {
  test('hashes with scrypt format and verifies matching vs non-matching passwords', async () => {
    const sample = 'TempPass#9182';
    const hash = await hashPassword(sample);
    assert.ok(isSupportedPasswordHash(hash));
    assert.ok(hash.startsWith('scrypt$'));
    assert.equal(hash.includes(sample), false);

    assert.equal(await verifyPassword(sample, hash), true);
    assert.equal(await verifyPassword('WrongPass#0000', hash), false);
    assert.equal(await verifyPassword(sample, 'plain-text-not-supported'), false);
    await assert.rejects(() => hashPassword('short'), {
      message: new RegExp(String(MIN_PASSWORD_LENGTH)),
    });
  });
});

describe('Admin Session & BLOG_EDITOR RBAC Isolation', () => {
  test('encodes and parses v2 tokens cleanly for ADMIN and BLOG_EDITOR', async () => {
    const editorToken = await createSessionToken({
      role: 'BLOG_EDITOR',
      email: 'blog@test.com',
      name: 'Urednik Auto magazina',
      userId: 'user-blog-1',
      mustChangePassword: true,
    });
    const parsed = await parseSessionToken(editorToken);
    assert.ok(parsed);
    assert.equal(parsed.role, 'BLOG_EDITOR');
    assert.equal(parsed.email, 'blog@test.com');
    assert.equal(parsed.userId, 'user-blog-1');
    assert.equal(parsed.mustChangePassword, true);

    assert.equal(canAccessFullAdmin('ADMIN'), true);
    assert.equal(canAccessFullAdmin('MANAGER'), true);
    assert.equal(canAccessFullAdmin('BLOG_EDITOR'), false);
    assert.equal(canAccessBlog('BLOG_EDITOR'), true);
  });

  test('validates route allowlists for BLOG_EDITOR', () => {
    assert.equal(isBlogAllowedApiPath('/api/admin/blog'), true);
    assert.equal(isBlogAllowedApiPath('/api/admin/blog/post-1/revisions'), true);
    assert.equal(isBlogAllowedApiPath('/api/admin/upload/presign'), true);
    assert.equal(isBlogAllowedApiPath('/api/admin/auth/change-password'), true);
    assert.equal(isBlogAllowedApiPath('/api/admin/vehicles'), false);
    assert.equal(isBlogAllowedApiPath('/api/admin/dealers'), false);
    assert.equal(isBlogAllowedApiPath('/api/admin/leads'), false);
    assert.equal(isBlogAllowedApiPath('/api/admin/settings'), false);
    assert.equal(isBlogAllowedApiPath('/api/admin/media/cleanup-temp'), false);
    assert.equal(isBlogAllowedApiPath('/api/admin/proxy-image'), false);

    assert.equal(isBlogAllowedAdminPagePath('/sr/admin/blog', 'sr'), true);
    assert.equal(isBlogAllowedAdminPagePath('/sr/admin/blog/new', 'sr'), true);
    assert.equal(isBlogAllowedAdminPagePath('/sr/admin/blog/account', 'sr'), true);
    assert.equal(isBlogAllowedAdminPagePath('/sr/admin', 'sr'), false);
    assert.equal(isBlogAllowedAdminPagePath('/sr/admin/vehicles', 'sr'), false);
    assert.equal(isBlogAllowedAdminPagePath('/sr/admin/settings', 'sr'), false);
  });

  test('enforces mustChangePassword and full-admin denial directly inside API handlers', async () => {
    const firstLoginToken = await createSessionToken({
      role: 'BLOG_EDITOR',
      email: 'blog@test.com',
      mustChangePassword: true,
    });
    const firstLoginCookie = `${ADMIN_COOKIE}=${firstLoginToken}`;

    const lockedCheck = await requireAdminApiAccess(
      makeRequest('http://localhost/api/admin/blog', { cookie: firstLoginCookie }),
      'blog',
    );
    assert.equal(lockedCheck.ok, false);
    if (!lockedCheck.ok) {
      assert.equal(lockedCheck.response.status, 403);
    }

    const allowedChangeCheck = await requireAdminApiAccess(
      makeRequest('http://localhost/api/admin/auth/change-password', { cookie: firstLoginCookie }),
      'blog',
      { allowMustChangePassword: true },
    );
    assert.equal(allowedChangeCheck.ok, true);

    const activeEditorToken = await createSessionToken({
      role: 'BLOG_EDITOR',
      email: 'blog@test.com',
      mustChangePassword: false,
    });
    const editorCookie = `${ADMIN_COOKIE}=${activeEditorToken}`;

    // Forbidden direct calls to non-blog endpoints return 403
    assert.equal((await vehiclesGet(makeRequest('http://localhost/api/admin/vehicles', { cookie: editorCookie }))).status, 403);
    assert.equal((await dealersGet(makeRequest('http://localhost/api/admin/dealers', { cookie: editorCookie }))).status, 403);
    assert.equal((await leadsGet(makeRequest('http://localhost/api/admin/leads', { cookie: editorCookie }))).status, 403);
    assert.equal((await settingsGet(makeRequest('http://localhost/api/admin/settings', { cookie: editorCookie }))).status, 403);
    assert.equal((await settingsPut(makeRequest('http://localhost/api/admin/settings', { method: 'PUT', cookie: editorCookie, body: {} }))).status, 403);
    assert.equal((await cleanupTempPost(makeRequest('http://localhost/api/admin/media/cleanup-temp', { method: 'POST', cookie: editorCookie }))).status, 403);
    assert.equal((await proxyImageGet(makeRequest('http://localhost/api/admin/proxy-image?url=https%3A%2F%2Fexample.com%2Fa.jpg', { cookie: editorCookie }))).status, 403);

    // Upload presign allows scope:'blog' kind:'image' (fails later only if R2 env missing = 500), but rejects vehicle/video with 403
    const vehicleUploadRes = await handleAdminUploadPresignPost(
      makeRequest('http://localhost/api/admin/upload/presign', {
        method: 'POST',
        cookie: editorCookie,
        body: { filename: 'car.jpg', contentType: 'image/jpeg', size: 1024, scope: 'vehicle', kind: 'image' },
      }),
    );
    assert.equal(vehicleUploadRes.status, 403);

    const videoUploadRes = await handleAdminUploadPresignPost(
      makeRequest('http://localhost/api/admin/upload/presign', {
        method: 'POST',
        cookie: editorCookie,
        body: { filename: 'clip.mp4', contentType: 'video/mp4', size: 1024, scope: 'blog', kind: 'video' },
      }),
    );
    assert.equal(videoUploadRes.status, 403);

    // Blog list handler allows active BLOG_EDITOR
    const { db } = createEditorialMockDb();
    const blogRes = await handleAdminBlogGet(
      makeRequest('http://localhost/api/admin/blog', { cookie: editorCookie }),
      db,
    );
    assert.equal(blogRes.status, 200);
  });
});

describe('Europe/Belgrade Timezone Scheduling Helpers (lib/blog-timezone)', () => {
  test('converts CET (winter) and CEST (summer) wall clock accurately to UTC ISO and back', () => {
    // January 15 (CET, UTC+1)
    const winterUtc = belgradeInputValueToUtcIso('2027-01-15T14:30');
    assert.equal(winterUtc, '2027-01-15T13:30:00.000Z');
    assert.equal(utcIsoToBelgradeInputValue(winterUtc), '2027-01-15T14:30');

    // July 15 (CEST, UTC+2)
    const summerUtc = belgradeInputValueToUtcIso('2027-07-15T14:30');
    assert.equal(summerUtc, '2027-07-15T12:30:00.000Z');
    assert.equal(utcIsoToBelgradeInputValue(summerUtc), '2027-07-15T14:30');

    const label = formatBelgradeDateTime(summerUtc, { includeTimeZoneLabel: true });
    assert.ok(label.includes(BELGRADE_TIME_ZONE));
    assert.ok(label.includes('14:30'));
  });
});

describe('Editorial Lifecycle: Working Draft, Scheduling, Revisions, Categories & Tags', () => {
  test('supports full draft -> schedule -> publish -> workingDraft -> publish_draft -> restore revision workflow', async () => {
    const { db, posts } = createEditorialMockDb();
    const category = await upsertBlogCategory(
      { name: 'Saveti za kupce', slug: 'saveti-za-kupce' },
      db,
    );

    const actor = { email: 'blog@test.com', name: 'Urednik Auto magazina' };
    const created = await createBlogPost(
      {
        title: 'Kako proveriti polovni dizel pre kupovine',
        excerpt: 'Detaljan pregled najvažnijih tačaka.',
        content: SAMPLE_CONTENT,
        categoryId: category.id,
        tags: ['Dizel', 'dizel', 'Polovnjaci'],
        authorName: 'Marko Marković',
        affiliateCtaEnabled: true,
        affiliatePlacement: 'inline',
        affiliateLabel: 'Proveri VIN istoriju',
        actor,
      },
      db,
    );

    assert.equal(created.editorialStatus, 'draft');
    assert.deepEqual(created.tags, ['Dizel', 'Polovnjaci']);
    assert.equal((await listBlogPostRevisions(created.id, db)).length, 1);

    // Future schedule -> hidden from public and sitemap
    const futureDate = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const scheduled = await updateBlogPost(
      created.id,
      { status: 'published', publishedAt: futureDate, saveMode: 'manual', actor },
      db,
    );
    assert.equal(scheduled.editorialStatus, 'scheduled');
    assert.equal(await getPublishedBlogPostBySlug(created.slug, db), null);
    assert.equal((await listPublishedBlogPosts({}, db)).total, 0);
    assert.equal((await getPublishedBlogSlugsForSitemap(db)).length, 0);

    // Filter scheduled & author on dashboard
    const scheduledList = await listBlogPostsForAdmin(
      { editorialStatus: 'scheduled', authorName: 'Marko Marković' },
      db,
    );
    assert.equal(scheduledList.total, 1);

    // Publish immediately
    const pastDate = new Date(Date.now() - 60 * 1000).toISOString();
    const published = await updateBlogPost(
      created.id,
      { status: 'published', publishedAt: pastDate, saveMode: 'manual', actor },
      db,
    );
    assert.equal(published.editorialStatus, 'published');
    const publicBeforeDraft = await getPublishedBlogPostBySlug(created.slug, db);
    assert.ok(publicBeforeDraft);
    assert.equal(publicBeforeDraft.title, 'Kako proveriti polovni dizel pre kupovine');
    assert.equal(publicBeforeDraft.affiliateCtaEnabled, true);
    assert.equal(publicBeforeDraft.affiliateLabel, 'Proveri VIN istoriju');
    assert.equal((await getPublishedBlogSlugsForSitemap(db)).length, 1);

    // Live autosave / working_draft does NOT modify published version or carVertical affiliate fields
    const withWorkingDraft = await updateBlogPost(
      created.id,
      {
        title: 'Novi radni naslov u pripremi',
        excerpt: 'Nova radna najava',
        saveMode: 'working_draft',
        actor,
      },
      db,
    );
    assert.equal(withWorkingDraft.title, 'Kako proveriti polovni dizel pre kupovine');
    assert.ok(withWorkingDraft.workingDraft);
    assert.equal(withWorkingDraft.workingDraft.title, 'Novi radni naslov u pripremi');

    const publicDuringDraft = await getPublishedBlogPostBySlug(created.slug, db);
    assert.equal(publicDuringDraft?.title, 'Kako proveriti polovni dizel pre kupovine');

    // Promote workingDraft live
    const promoted = await updateBlogPost(
      created.id,
      { saveMode: 'publish_draft', actor },
      db,
    );
    assert.equal(promoted.title, 'Novi radni naslov u pripremi');
    assert.equal(promoted.workingDraft, null);
    assert.equal(posts.get(created.id).affiliateCtaEnabled, true);

    const publicAfterPromote = await getPublishedBlogPostBySlug(created.slug, db);
    assert.equal(publicAfterPromote?.title, 'Novi radni naslov u pripremi');

    // Revisions history and restore
    const revisions = await listBlogPostRevisions(created.id, db);
    assert.ok(revisions.length >= 3);
    const oldestRevision = revisions[revisions.length - 1];
    assert.equal(oldestRevision.title, 'Kako proveriti polovni dizel pre kupovine');

    // Restore into working_draft on live article
    const restoredDraft = await restoreBlogPostRevision(
      created.id,
      oldestRevision.id,
      { mode: 'working_draft', actor: { email: 'blog@test.com', name: 'Urednik' } },
      db,
    );
    assert.equal(restoredDraft.workingDraft?.title, 'Kako proveriti polovni dizel pre kupovine');
    const discarded = await discardBlogWorkingDraft(created.id, db);
    assert.equal(discarded.workingDraft, null);

    // Restore directly live
    const restoredLive = await restoreBlogPostRevision(
      created.id,
      oldestRevision.id,
      { mode: 'live', actor: { email: 'blog@test.com', name: 'Urednik' } },
      db,
    );
    assert.equal(restoredLive.title, 'Kako proveriti polovni dizel pre kupovine');

    // Tags and category management
    assert.deepEqual(normalizeBlogTags(['BMW', 'bmw', ' Audi ']), ['BMW', 'Audi']);
    const tagsBefore = await listBlogTags(db);
    assert.equal(tagsBefore.length, 2);
    await renameBlogTag('Dizel', 'Dizel motori', db);
    const tagsRenamed = await listBlogTags(db);
    assert.ok(tagsRenamed.some((t) => t.name === 'Dizel motori'));
    await deleteBlogTag('Polovnjaci', db);
    const tagsAfterDelete = await listBlogTags(db);
    assert.equal(tagsAfterDelete.length, 1);

    const updatedCat = await updateBlogCategory(category.id, { name: 'Vodiči' }, db);
    assert.equal(updatedCat.name, 'Vodiči');
    await deleteBlogCategory(category.id, db);
    const detailAfterCatDel = await getBlogPostByIdForAdmin(created.id, db);
    assert.equal(detailAfterCatDel?.categoryId, null);

    assert.equal(computeBlogEditorialStatus('draft', null), 'draft');
    assert.equal(computeBlogEditorialStatus('archived', pastDate), 'archived');
  });
});

describe('Editorial Rule: Zero Em Dashes in Editorial UI', () => {
  test('new and updated editorial UI components contain zero em dashes', async () => {
    const files = [
      'components/admin/AdminBlogListClient.tsx',
      'components/admin/BlogFormClient.tsx',
      'components/admin/BlogPreviewModal.tsx',
      'components/admin/BlogRevisionsDrawer.tsx',
      'components/admin/BlogAccountClient.tsx',
      'components/admin/AdminSidebar.tsx',
      'components/admin/AdminMobileNav.tsx',
      'components/admin/AdminTopBar.tsx',
    ];
    for (const rel of files) {
      const content = await fs.readFile(path.join(process.cwd(), rel), 'utf8');
      assert.equal(content.includes('\u2014'), false, `Found em dash in ${rel}`);
    }
  });
});

describe('BLOG_EDITOR First-Login & Password-Change Lifecycle Regression', () => {
  test('logs in with initial password, updates password hash and mustChangePassword, rejects old password (401), and allows subsequent login with BLOG_EDITOR access', async () => {
    const initialPw = 'InitialTempPass123!';
    const permanentPw = 'PermanentEditorPass987!';

    const userStore = new Map<
      string,
      {
        id: string;
        email: string;
        name: string;
        role: string;
        passwordHash: string;
        mustChangePassword: boolean;
        passwordUpdatedAt: Date | null;
      }
    >();

    const editorId = 'editor-lifecycle-1';
    userStore.set('repro-lifecycle@test.local', {
      id: editorId,
      email: 'repro-lifecycle@test.local',
      name: 'Urednik Auto magazina',
      role: 'BLOG_EDITOR',
      passwordHash: await hashPassword(initialPw),
      mustChangePassword: true,
      passwordUpdatedAt: null,
    });

    const findUserByEmail = async (email: string) =>
      userStore.get(email.toLowerCase()) ?? null;
    const findUserById = async (id: string) =>
      Array.from(userStore.values()).find((u) => u.id === id) ?? null;
    const updateUserById = async (
      id: string,
      data: { passwordHash: string; mustChangePassword: boolean; passwordUpdatedAt: Date },
    ) => {
      const existing = await findUserById(id);
      assert.ok(existing, 'Expected user row to exist during update');
      existing.passwordHash = data.passwordHash;
      existing.mustChangePassword = data.mustChangePassword;
      existing.passwordUpdatedAt = data.passwordUpdatedAt;
    };

    const makeAuthReq = (url: string, body: unknown, cookie?: string) => {
      const headers = new Headers({
        'content-type': 'application/json',
        'x-forwarded-for': '198.51.100.77',
      });
      if (cookie) headers.set('cookie', cookie);
      return new NextRequest(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });
    };

    // 1. Initial login with temporary password -> redirects to firstLogin password change
    const login1Res = await handleAdminLoginPost(
      makeAuthReq('http://localhost/api/admin/auth/login', {
        email: 'repro-lifecycle@test.local',
        password: initialPw,
        locale: 'sr',
      }),
      { findUserByEmail },
    );
    assert.equal(login1Res.status, 200);
    assert.equal(login1Res.headers.get('cache-control'), 'no-store');
    const login1Data = await login1Res.json();
    assert.equal(login1Data.role, 'BLOG_EDITOR');
    assert.equal(login1Data.mustChangePassword, true);
    assert.equal(login1Data.redirectTo, '/sr/admin/blog/account?firstLogin=1');

    const firstCookieToken = login1Res.cookies.get(ADMIN_COOKIE)?.value;
    assert.ok(firstCookieToken, 'Expected admin_token cookie on first login');
    const firstCookieHeader = `${ADMIN_COOKIE}=${firstCookieToken}`;

    // 2. Change password via API using session cookie from step 1
    const changeRes = await handleAdminChangePasswordPost(
      makeAuthReq(
        'http://localhost/api/admin/auth/change-password',
        { currentPassword: initialPw, newPassword: permanentPw },
        firstCookieHeader,
      ),
      { hasDatabase: true, findUserById, updateUserById },
    );
    assert.equal(changeRes.status, 200);
    assert.equal(changeRes.headers.get('cache-control'), 'no-store');
    const changeData = await changeRes.json();
    assert.equal(changeData.success, true);
    assert.equal(changeData.mustChangePassword, false);
    assert.equal(changeData.redirectTo, '/sr/admin/blog');

    const updatedUser = await findUserById(editorId);
    assert.ok(updatedUser);
    assert.equal(updatedUser.mustChangePassword, false);
    assert.ok(updatedUser.passwordUpdatedAt instanceof Date);
    assert.equal(await verifyPassword(permanentPw, updatedUser.passwordHash), true);
    assert.equal(await verifyPassword(initialPw, updatedUser.passwordHash), false);

    // Session token issued on password change has mustChangePassword=false
    const updatedToken = changeRes.cookies.get(ADMIN_COOKIE)?.value;
    assert.ok(updatedToken);
    const parsedUpdatedSession = await parseSessionToken(updatedToken);
    assert.equal(parsedUpdatedSession?.role, 'BLOG_EDITOR');
    assert.equal(parsedUpdatedSession?.mustChangePassword, false);

    // 3. Subsequent login in a fresh session with old password -> 401
    const oldPwRetryRes = await handleAdminLoginPost(
      makeAuthReq('http://localhost/api/admin/auth/login', {
        email: 'repro-lifecycle@test.local',
        password: initialPw,
        locale: 'sr',
      }),
      { findUserByEmail },
    );
    assert.equal(oldPwRetryRes.status, 401);

    // 4. Subsequent login in a fresh session with new permanent password -> 200 directly to /sr/admin/blog
    const newPwLoginRes = await handleAdminLoginPost(
      makeAuthReq('http://localhost/api/admin/auth/login', {
        email: 'repro-lifecycle@test.local',
        password: permanentPw,
        locale: 'sr',
      }),
      { findUserByEmail },
    );
    assert.equal(newPwLoginRes.status, 200);
    const newPwLoginData = await newPwLoginRes.json();
    assert.equal(newPwLoginData.role, 'BLOG_EDITOR');
    assert.equal(newPwLoginData.mustChangePassword, false);
    assert.equal(newPwLoginData.redirectTo, '/sr/admin/blog');

    const freshCookieToken = newPwLoginRes.cookies.get(ADMIN_COOKIE)?.value;
    assert.ok(freshCookieToken);
    const freshCookieHeader = `${ADMIN_COOKIE}=${freshCookieToken}`;

    // 5. Verify BLOG_EDITOR RBAC after re-login: blog allowed (not 401/403), dealers blocked (403)
    const blogAccess = await requireAdminApiAccess(
      makeRequest('http://localhost/api/admin/blog', { cookie: freshCookieHeader }),
      'blog',
    );
    assert.equal(blogAccess.ok, true);

    const dealersDeniedRes = await dealersGet(
      makeRequest('http://localhost/api/admin/dealers', { cookie: freshCookieHeader }),
    );
    assert.equal(dealersDeniedRes.status, 403);
  });
});

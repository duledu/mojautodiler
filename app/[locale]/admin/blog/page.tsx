import { requireAdminPageSession } from '@/lib/admin-session-server';
import {
  listBlogCategories,
  listBlogPostsForAdmin,
  listBlogTags,
} from '@/lib/db/blog';
import AdminBlogListClient from '@/components/admin/AdminBlogListClient';
import type {
  BlogCategory,
  BlogPostAdminSummary,
  BlogTagSummary,
} from '@/types/blog';

export const dynamic = 'force-dynamic';

export default async function AdminBlogPage({
  params,
}: {
  readonly params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  await requireAdminPageSession(locale, 'blog');

  let initialPosts: BlogPostAdminSummary[] = [];
  let initialCategories: BlogCategory[] = [];
  let initialTags: BlogTagSummary[] = [];

  try {
    const [postsResult, categories, tags] = await Promise.all([
      listBlogPostsForAdmin({ page: 1, pageSize: 50 }),
      listBlogCategories(),
      listBlogTags(),
    ]);
    initialPosts = postsResult.items;
    initialCategories = categories;
    initialTags = tags;
  } catch (err) {
    console.warn(
      '[ADMIN BLOG] Unable to load initial blog rows (migration may be pending):',
      err instanceof Error ? err.message : String(err),
    );
  }

  return (
    <AdminBlogListClient
      initialPosts={initialPosts}
      initialCategories={initialCategories}
      initialTags={initialTags}
    />
  );
}

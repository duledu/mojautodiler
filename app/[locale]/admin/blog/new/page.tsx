import { canAccessFullAdmin } from '@/lib/admin-auth';
import { requireAdminPageSession } from '@/lib/admin-session-server';
import { listBlogCategories, listBlogTags } from '@/lib/db/blog';
import { getActiveVehicles } from '@/lib/db/vehicles';
import BlogFormClient from '@/components/admin/BlogFormClient';
import type { BlogCategory, BlogTagSummary } from '@/types/blog';
import type { Vehicle } from '@/types/vehicle';

export const dynamic = 'force-dynamic';

export default async function NewBlogPostPage({
  params,
}: {
  readonly params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const session = await requireAdminPageSession(locale, 'blog');
  const canLinkVehicles = canAccessFullAdmin(session.role);

  let categories: BlogCategory[] = [];
  let tags: BlogTagSummary[] = [];
  let availableVehicles: Vehicle[] = [];

  try {
    [categories, tags, availableVehicles] = await Promise.all([
      listBlogCategories(),
      listBlogTags(),
      canLinkVehicles ? getActiveVehicles() : Promise.resolve([]),
    ]);
  } catch (err) {
    console.warn(
      '[ADMIN BLOG NEW] Initial load warning:',
      err instanceof Error ? err.message : String(err),
    );
  }

  return (
    <BlogFormClient
      mode="new"
      initialCategories={categories}
      initialTags={tags}
      availableVehicles={availableVehicles}
      canLinkVehicles={canLinkVehicles}
    />
  );
}

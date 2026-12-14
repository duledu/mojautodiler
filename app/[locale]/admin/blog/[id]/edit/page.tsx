import { notFound } from 'next/navigation';
import { canAccessFullAdmin } from '@/lib/admin-auth';
import { requireAdminPageSession } from '@/lib/admin-session-server';
import {
  getBlogPostByIdForAdmin,
  listBlogCategories,
  listBlogTags,
} from '@/lib/db/blog';
import { getActiveVehicles } from '@/lib/db/vehicles';
import BlogFormClient from '@/components/admin/BlogFormClient';

export const dynamic = 'force-dynamic';

export default async function EditBlogPostPage({
  params,
}: {
  readonly params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  const session = await requireAdminPageSession(locale, 'blog');
  const canLinkVehicles = canAccessFullAdmin(session.role);

  const [post, categories, tags, availableVehicles] = await Promise.all([
    getBlogPostByIdForAdmin(id),
    listBlogCategories().catch(() => []),
    listBlogTags().catch(() => []),
    canLinkVehicles ? getActiveVehicles().catch(() => []) : Promise.resolve([]),
  ]);

  if (!post) notFound();

  return (
    <BlogFormClient
      mode="edit"
      post={post}
      initialCategories={categories}
      initialTags={tags}
      availableVehicles={availableVehicles}
      canLinkVehicles={canLinkVehicles}
    />
  );
}

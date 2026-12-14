import { requireAdminPageSession } from '@/lib/admin-session-server';
import BlogAccountClient from '@/components/admin/BlogAccountClient';

export const dynamic = 'force-dynamic';

export default async function AdminBlogAccountPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ locale: string }>;
  readonly searchParams: Promise<{ firstLogin?: string }>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  const session = await requireAdminPageSession(locale, 'blog', {
    allowMustChangePassword: true,
  });

  return (
    <BlogAccountClient
      locale={locale}
      firstLoginPrompt={sp.firstLogin === '1'}
      user={{
        email: session.email,
        name: session.name,
        role: session.role,
        mustChangePassword: Boolean(session.mustChangePassword),
        hasDbAccount: Boolean(session.userId),
      }}
    />
  );
}

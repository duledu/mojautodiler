import { cookies } from 'next/headers';
import { redirect, notFound } from 'next/navigation';
import { ADMIN_COOKIE, canAccessFullAdmin, parseSessionToken } from '@/lib/admin-auth';
import { isValidLocale, type Locale } from '@/lib/i18n';
import AdminLoginClient from '@/components/admin/AdminLoginClient';

export const metadata = { title: 'Admin Login' };

export default async function AdminLoginPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ locale: string }>;
  readonly searchParams: Promise<{ from?: string }>;
}) {
  const { locale } = await params;
  if (!isValidLocale(locale)) notFound();

  // If already authenticated, go directly to role-appropriate dashboard
  const jar = await cookies();
  const token = jar.get(ADMIN_COOKIE)?.value;
  const session = token ? await parseSessionToken(token) : null;
  if (session) {
    if (session.mustChangePassword) {
      redirect(`/${locale}/admin/blog/account?firstLogin=1`);
    }
    if (!canAccessFullAdmin(session.role)) {
      redirect(`/${locale}/admin/blog`);
    }
    redirect(`/${locale}/admin`);
  }

  const { from } = await searchParams;
  // Validate the `from` param so we never redirect to an external URL
  const redirectTo =
    from && from.startsWith(`/${locale}/admin`) && !from.includes('/admin/login')
      ? from
      : `/${locale}/admin`;

  return <AdminLoginClient locale={locale as Locale} redirectTo={redirectTo} />;
}

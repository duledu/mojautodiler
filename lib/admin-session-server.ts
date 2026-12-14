import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  ADMIN_COOKIE,
  canAccessBlog,
  canAccessFullAdmin,
  parseSessionToken,
  type AdminSession,
  type AdminSessionRole,
} from '@/lib/admin-auth';
import { prisma } from '@/lib/prisma';

/**
 * Reads the current admin session from cookies and, when backed by a DB userId,
 * refreshes role / mustChangePassword / name directly from Prisma.
 */
export async function getServerAdminSession(): Promise<AdminSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE)?.value;
  if (!token) return null;

  const session = await parseSessionToken(token);
  if (!session) return null;

  if (session.userId && process.env.DATABASE_URL) {
    try {
      const dbUser = await prisma.adminUser.findUnique({
        where: { id: session.userId },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          mustChangePassword: true,
        },
      });
      if (!dbUser) return null;
      return {
        ...session,
        email: dbUser.email,
        name: dbUser.name?.trim() || session.name,
        role: dbUser.role as AdminSessionRole,
        mustChangePassword: dbUser.mustChangePassword,
      };
    } catch {
      // If DB check fails transiently, fall back to signed token claims
    }
  }

  return session;
}

/**
 * Server-component page guard enforcing role boundaries and first-login password change.
 */
export async function requireAdminPageSession(
  locale: string,
  scope: 'full' | 'blog',
  options?: { readonly allowMustChangePassword?: boolean },
): Promise<AdminSession> {
  const session = await getServerAdminSession();
  if (!session) {
    redirect(`/${locale}/admin/login`);
  }

  if (session.mustChangePassword && !options?.allowMustChangePassword) {
    redirect(`/${locale}/admin/blog/account?firstLogin=1`);
  }

  if (scope === 'full' && !canAccessFullAdmin(session.role)) {
    redirect(`/${locale}/admin/blog`);
  }

  if (scope === 'blog' && !canAccessBlog(session.role)) {
    redirect(`/${locale}/admin/login`);
  }

  return session;
}

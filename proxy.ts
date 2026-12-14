import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import {
  ADMIN_COOKIE,
  canAccessFullAdmin,
  isBlogAllowedAdminPagePath,
  isBlogAllowedApiPath,
  parseSessionToken,
} from '@/lib/admin-auth';
import {
  isSiteLockEnabled,
  shouldBypassLock,
  computePreviewToken,
  LOCK_COOKIE,
} from '@/lib/site-lock';

const LOCALES = ['sr'] as const;

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // ── Canonical host permanent redirect (non-www → www) ─────────────────────
  // Only triggers on exact apex host `mojautodiler.com` (never on localhost,
  // preview hosts, or `www.mojautodiler.com`) to prevent redirect loops.
  const requestHost = (
    request.headers.get('x-forwarded-host') ??
    request.headers.get('host') ??
    ''
  )
    .split(':')[0]
    .toLowerCase();

  if (requestHost === 'mojautodiler.com') {
    const targetPath = pathname === '/' ? '/sr' : pathname;
    const targetUrl = new URL(
      `${targetPath}${request.nextUrl.search}`,
      'https://www.mojautodiler.com',
    );
    return NextResponse.redirect(targetUrl, 308);
  }

  // ── Site lock (public preview gate) ──────────────────────────────────────────
  // Runs before admin protection. Bypass list covers admin routes, API, _next,
  // static assets, and the /lock page itself.
  if (isSiteLockEnabled() && !shouldBypassLock(pathname)) {
    const cookie = request.cookies.get(LOCK_COOKIE);
    const valid = cookie?.value
      ? cookie.value === (await computePreviewToken())
      : false;

    if (!valid) {
      const lockUrl = new URL('/lock', request.url);
      lockUrl.searchParams.set('from', pathname + (request.nextUrl.search ?? ''));
      return NextResponse.redirect(lockUrl);
    }
  }

  // ── Protect admin JSON API routes (/api/admin/* except auth login/logout) ──
  if (
    pathname.startsWith('/api/admin/') &&
    pathname !== '/api/admin/auth/login' &&
    pathname !== '/api/admin/auth/logout'
  ) {
    const token = request.cookies.get(ADMIN_COOKIE)?.value;
    const session = token ? await parseSessionToken(token) : null;
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const isAuthAccountEndpoint =
      pathname === '/api/admin/auth/me' || pathname === '/api/admin/auth/change-password';

    if (session.mustChangePassword && !isAuthAccountEndpoint) {
      return NextResponse.json(
        {
          success: false,
          error: 'Potrebna je promena lozinke pri prvoj prijavi.',
          code: 'MUST_CHANGE_PASSWORD',
        },
        { status: 403 },
      );
    }

    if (!canAccessFullAdmin(session.role) && !isBlogAllowedApiPath(pathname)) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: nemate dozvolu za ovu rutu.' },
        { status: 403 },
      );
    }

    return NextResponse.next();
  }

  // ── Protect locale admin UI routes (/sr/admin/*) ──────────────────────────
  const locale = LOCALES.find((l) => pathname.startsWith(`/${l}/admin`));
  if (!locale) return NextResponse.next();

  const isLoginPage = pathname === `/${locale}/admin/login`;
  const isAccountPage = pathname === `/${locale}/admin/blog/account`;

  const token = request.cookies.get(ADMIN_COOKIE)?.value;
  const session = token ? await parseSessionToken(token) : null;

  // Already logged in → skip the login page, go straight to role dashboard
  if (isLoginPage && session) {
    if (session.mustChangePassword) {
      return NextResponse.redirect(
        new URL(`/${locale}/admin/blog/account?firstLogin=1`, request.url),
      );
    }
    const target = canAccessFullAdmin(session.role)
      ? `/${locale}/admin`
      : `/${locale}/admin/blog`;
    return NextResponse.redirect(new URL(target, request.url));
  }

  // Unauthenticated on any protected admin route → send to login
  if (!isLoginPage && !session) {
    const loginUrl = new URL(`/${locale}/admin/login`, request.url);
    loginUrl.searchParams.set('from', pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Enforce mandatory password change before accessing admin workspace
  if (session && session.mustChangePassword && !isAccountPage && !isLoginPage) {
    return NextResponse.redirect(
      new URL(`/${locale}/admin/blog/account?firstLogin=1`, request.url),
    );
  }

  // Restrict BLOG_EDITOR strictly to Auto magazin routes (/sr/admin/blog*)
  if (
    session &&
    !canAccessFullAdmin(session.role) &&
    !isBlogAllowedAdminPagePath(pathname, locale)
  ) {
    return NextResponse.redirect(new URL(`/${locale}/admin/blog`, request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    // All routes except Next.js static files and images — lock check needs full coverage.
    // The shouldBypassLock() helper inside the proxy handler excludes admin, api,
    // _next, and static assets from the lock check.
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};

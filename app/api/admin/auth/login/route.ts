import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_COOKIE,
  SESSION_MAX_AGE,
  createSessionToken,
  validateCredentials,
  type AdminSessionRole,
} from '@/lib/admin-auth';
import { isSupportedPasswordHash, verifyPassword } from '@/lib/password-hash';
import { prisma } from '@/lib/prisma';
import { checkRateLimit } from '@/lib/rate-limit';

function getClientIp(request: NextRequest): string {
  return (
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('x-real-ip') ??
    'unknown'
  );
}

function resolvePostLoginRedirect(options: {
  locale: string;
  role: AdminSessionRole;
  mustChangePassword: boolean;
  from?: string;
}): string {
  const { locale, role, mustChangePassword, from } = options;
  if (mustChangePassword) {
    return `/${locale}/admin/blog/account?firstLogin=1`;
  }
  if (role === 'BLOG_EDITOR') {
    if (
      from &&
      (from === `/${locale}/admin/blog` || from.startsWith(`/${locale}/admin/blog/`))
    ) {
      return from;
    }
    return `/${locale}/admin/blog`;
  }
  if (
    from &&
    from.startsWith(`/${locale}/admin`) &&
    !from.includes('/admin/login')
  ) {
    return from;
  }
  return `/${locale}/admin`;
}

export interface LoginDbUser {
  readonly id: string;
  readonly email: string;
  readonly name: string | null;
  readonly role: string;
  readonly passwordHash: string;
  readonly mustChangePassword: boolean;
}

export interface AdminLoginDeps {
  readonly findUserByEmail?: (email: string) => Promise<LoginDbUser | null>;
}

const AUTH_NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

export async function handleAdminLoginPost(
  request: NextRequest,
  deps?: AdminLoginDeps,
) {
  // ── Rate limiting ─────────────────────────────────────────────────────────
  const ip = getClientIp(request);
  const rateLimit = checkRateLimit(`login:${ip}`);

  if (!rateLimit.allowed) {
    const retryAfterSec = Math.ceil(rateLimit.retryAfterMs / 1000);
    return NextResponse.json(
      { error: 'Too many login attempts. Please try again later.' },
      {
        status: 429,
        headers: {
          ...AUTH_NO_STORE_HEADERS,
          'Retry-After': String(retryAfterSec),
          'X-RateLimit-Limit': '5',
          'X-RateLimit-Remaining': '0',
        },
      },
    );
  }

  // ── Parse body ────────────────────────────────────────────────────────────
  let email: string;
  let password: string;
  let from: string | undefined;
  let locale = 'sr';

  try {
    const body = (await request.json()) as {
      email?: unknown;
      password?: unknown;
      from?: unknown;
      locale?: unknown;
    };
    email = String(body.email ?? '').trim().toLowerCase();
    password = String(body.password ?? '');
    from = typeof body.from === 'string' ? body.from.trim() : undefined;
    if (body.locale === 'sr') locale = 'sr';
  } catch {
    return NextResponse.json(
      { error: 'Invalid request body' },
      { status: 400, headers: AUTH_NO_STORE_HEADERS },
    );
  }

  if (!email || !password) {
    return NextResponse.json(
      { error: 'Invalid email or password' },
      { status: 401, headers: AUTH_NO_STORE_HEADERS },
    );
  }

  // ── 1. DB user lookup (supports BLOG_EDITOR and DB-backed ADMIN users) ────
  let authenticatedSession: {
    userId?: string;
    email: string;
    name: string;
    role: AdminSessionRole;
    mustChangePassword: boolean;
  } | null = null;

  const findUserByEmail =
    deps?.findUserByEmail ??
    (process.env.DATABASE_URL
      ? (targetEmail: string) =>
          prisma.adminUser.findUnique({
            where: { email: targetEmail },
            select: {
              id: true,
              email: true,
              name: true,
              role: true,
              passwordHash: true,
              mustChangePassword: true,
            },
          })
      : null);

  if (findUserByEmail) {
    try {
      const dbUser = await findUserByEmail(email);
      if (
        dbUser &&
        isSupportedPasswordHash(dbUser.passwordHash) &&
        (await verifyPassword(password, dbUser.passwordHash))
      ) {
        authenticatedSession = {
          userId: dbUser.id,
          email: dbUser.email,
          name:
            dbUser.name?.trim() ||
            (dbUser.role === 'BLOG_EDITOR'
              ? 'Urednik Auto magazina'
              : 'Moj Auto Diler Admin'),
          role: dbUser.role as AdminSessionRole,
          mustChangePassword: Boolean(dbUser.mustChangePassword),
        };
      }
    } catch (err) {
      console.warn(
        '[AUTH] DB user lookup failed, checking env credentials:',
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  // ── 2. Fallback to env ADMIN credentials ──────────────────────────────────
  if (!authenticatedSession) {
    const adminEmailSet = !!process.env.ADMIN_EMAIL;
    const adminPasswordSet = !!process.env.ADMIN_PASSWORD;

    if (!adminEmailSet || !adminPasswordSet) {
      console.error(
        '[AUTH] Login failed: ADMIN_EMAIL or ADMIN_PASSWORD env var is not set and DB login did not match.',
      );
      return NextResponse.json(
        { error: 'Invalid email or password' },
        { status: 401, headers: AUTH_NO_STORE_HEADERS },
      );
    }

    if (!validateCredentials(email, password)) {
      console.warn(
        '[AUTH] Login failed: credentials did not match for email:',
        email.replace(/(?<=.).(?=.*@)/g, '*'),
      );
      return NextResponse.json(
        { error: 'Invalid email or password' },
        { status: 401, headers: AUTH_NO_STORE_HEADERS },
      );
    }

    authenticatedSession = {
      email,
      name: 'Moj Auto Diler Admin',
      role: 'ADMIN',
      mustChangePassword: false,
    };
  }

  console.info(
    `[AUTH] Login successful (role=${authenticatedSession.role}) — issuing session cookie.`,
  );

  // ── Issue session cookie ──────────────────────────────────────────────────
  const token = await createSessionToken(authenticatedSession);
  const redirectTo = resolvePostLoginRedirect({
    locale,
    role: authenticatedSession.role,
    mustChangePassword: authenticatedSession.mustChangePassword,
    from,
  });

  const response = NextResponse.json(
    {
      ok: true,
      role: authenticatedSession.role,
      mustChangePassword: authenticatedSession.mustChangePassword,
      redirectTo,
    },
    { headers: AUTH_NO_STORE_HEADERS },
  );

  response.cookies.set(ADMIN_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: SESSION_MAX_AGE,
    path: '/',
  });
  return response;
}

export async function POST(request: NextRequest) {
  return handleAdminLoginPost(request);
}

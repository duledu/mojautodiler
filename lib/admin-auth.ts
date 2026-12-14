import { NextResponse } from 'next/server';

/**
 * Admin auth & RBAC utilities — uses Web Crypto API so they run in both
 * Edge Runtime (`proxy.ts`) and Node.js Runtime (API routes / server components).
 */

export const ADMIN_COOKIE = 'admin_token';
export const SESSION_MAX_AGE = 60 * 60 * 8; // 8 hours in seconds

export type AdminSessionRole = 'ADMIN' | 'MANAGER' | 'BLOG_EDITOR';

export interface AdminSession {
  readonly role: AdminSessionRole;
  readonly email: string;
  readonly name: string;
  readonly userId?: string;
  readonly mustChangePassword?: boolean;
  readonly iat: number;
}

const VALID_ROLES = new Set<AdminSessionRole>(['ADMIN', 'MANAGER', 'BLOG_EDITOR']);

// ─── Internal helpers ────────────────────────────────────────────────────────

function getSecret(): string {
  return process.env.ADMIN_SECRET ?? 'dev-fallback-secret-change-before-production';
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

function base64UrlToBytes(b64u: string): Uint8Array {
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

function encodeBase64UrlUtf8(text: string): string {
  return bytesToBase64Url(new TextEncoder().encode(text));
}

function decodeBase64UrlUtf8(b64u: string): string {
  return new TextDecoder().decode(base64UrlToBytes(b64u));
}

async function hmacSign(data: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(getSecret()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return bytesToBase64Url(new Uint8Array(sig));
}

async function hmacVerify(data: string, sig: string): Promise<boolean> {
  try {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      enc.encode(getSecret()),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    const sigBytes = base64UrlToBytes(sig);
    // crypto.subtle.verify performs a constant-time comparison internally
    return await crypto.subtle.verify('HMAC', key, sigBytes as BufferSource, enc.encode(data));
  } catch {
    return false;
  }
}

// ─── Role & Path Guards ──────────────────────────────────────────────────────

export function canAccessFullAdmin(role: AdminSessionRole): boolean {
  return role === 'ADMIN' || role === 'MANAGER';
}

export function canAccessBlog(role: AdminSessionRole): boolean {
  return role === 'ADMIN' || role === 'MANAGER' || role === 'BLOG_EDITOR';
}

export function isBlogAllowedApiPath(pathname: string): boolean {
  if (pathname.startsWith('/api/admin/auth/')) return true;
  if (pathname === '/api/admin/blog' || pathname.startsWith('/api/admin/blog/')) return true;
  if (pathname === '/api/admin/upload/presign') return true;
  return false;
}

export function isBlogAllowedAdminPagePath(pathname: string, locale: string): boolean {
  if (pathname === `/${locale}/admin/login`) return true;
  if (pathname === `/${locale}/admin/blog` || pathname.startsWith(`/${locale}/admin/blog/`)) {
    return true;
  }
  return false;
}

// ─── Session Tokens ──────────────────────────────────────────────────────────

export interface CreateSessionInput {
  readonly role?: AdminSessionRole;
  readonly email?: string;
  readonly name?: string;
  readonly userId?: string;
  readonly mustChangePassword?: boolean;
}

/**
 * Creates a signed v2 session token: `v2.{base64url(json)}.{hmac}`.
 * Calling with no arguments creates a standard `ADMIN` session for backward
 * compatibility with existing callers and tests.
 */
export async function createSessionToken(input?: CreateSessionInput): Promise<string> {
  const iat = Math.floor(Date.now() / 1000);
  const role: AdminSessionRole =
    input?.role && VALID_ROLES.has(input.role) ? input.role : 'ADMIN';
  const payload = {
    role,
    email: (input?.email ?? process.env.ADMIN_EMAIL ?? 'admin@mojautodiler.com').trim().toLowerCase(),
    name: (input?.name ?? (role === 'BLOG_EDITOR' ? 'Urednik Auto magazina' : 'Moj Auto Diler Admin')).trim(),
    ...(input?.userId ? { userId: input.userId } : {}),
    mustChangePassword: Boolean(input?.mustChangePassword),
    iat,
  };
  const body = `v2.${encodeBase64UrlUtf8(JSON.stringify(payload))}`;
  const sig = await hmacSign(body);
  return `${body}.${sig}`;
}

/**
 * Parses and verifies a session token (`v2.*` or legacy `{iat}.{hmac}`).
 * Returns null if the token is malformed, expired, or has an invalid signature.
 */
export async function parseSessionToken(token: string): Promise<AdminSession | null> {
  try {
    if (!token || typeof token !== 'string') return null;

    if (token.startsWith('v2.')) {
      const lastDot = token.lastIndexOf('.');
      if (lastDot <= 3) return null;
      const body = token.slice(0, lastDot);
      const sig = token.slice(lastDot + 1);
      if (!(await hmacVerify(body, sig))) return null;

      const payloadJson = decodeBase64UrlUtf8(body.slice(3));
      const parsed = JSON.parse(payloadJson) as Partial<AdminSession>;
      if (
        typeof parsed.iat !== 'number' ||
        !Number.isFinite(parsed.iat) ||
        Date.now() / 1000 - parsed.iat > SESSION_MAX_AGE
      ) {
        return null;
      }
      if (!parsed.role || !VALID_ROLES.has(parsed.role)) return null;

      return {
        role: parsed.role,
        email: typeof parsed.email === 'string' ? parsed.email : 'admin@mojautodiler.com',
        name: typeof parsed.name === 'string' && parsed.name ? parsed.name : 'Moj Auto Diler',
        ...(typeof parsed.userId === 'string' && parsed.userId ? { userId: parsed.userId } : {}),
        mustChangePassword: Boolean(parsed.mustChangePassword),
        iat: parsed.iat,
      };
    }

    // Legacy `{iat}.{hmac}` token (ADMIN only)
    const dotIdx = token.indexOf('.');
    if (dotIdx === -1) return null;
    const iat = token.slice(0, dotIdx);
    const sig = token.slice(dotIdx + 1);
    const iatNum = parseInt(iat, 10);
    if (Number.isNaN(iatNum)) return null;
    if (Date.now() / 1000 - iatNum > SESSION_MAX_AGE) return null;
    if (!(await hmacVerify(iat, sig))) return null;

    return {
      role: 'ADMIN',
      email: (process.env.ADMIN_EMAIL ?? 'admin@mojautodiler.com').trim().toLowerCase(),
      name: 'Moj Auto Diler Admin',
      mustChangePassword: false,
      iat: iatNum,
    };
  } catch {
    return null;
  }
}

/**
 * Returns true if the token is structurally valid, HMAC-correct, and not expired.
 */
export async function verifySessionToken(token: string): Promise<boolean> {
  return Boolean(await parseSessionToken(token));
}

/**
 * Validates credentials against env vars.
 * Used as fallback when DB admin user lookup does not match.
 */
export function validateCredentials(email: string, password: string): boolean {
  const expectedEmail = process.env.ADMIN_EMAIL ?? '';
  const expectedPassword = process.env.ADMIN_PASSWORD ?? '';
  if (!expectedEmail || !expectedPassword) return false;
  return email === expectedEmail && password === expectedPassword;
}

export interface CookieRequestLike {
  cookies?: { get(name: string): { value: string } | undefined };
  headers?: { get(name: string): string | null };
}

export function extractAdminCookieToken(request: CookieRequestLike): string | undefined {
  let token = request.cookies?.get(ADMIN_COOKIE)?.value;
  if (!token && request.headers) {
    const cookieHeader = request.headers.get('cookie') ?? '';
    const match = cookieHeader
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${ADMIN_COOKIE}=`));
    if (match) {
      token = decodeURIComponent(match.slice(ADMIN_COOKIE.length + 1));
    }
  }
  return token;
}

export async function getSessionFromRequest(
  request: CookieRequestLike,
): Promise<AdminSession | null> {
  const token = extractAdminCookieToken(request);
  if (!token) return null;
  return parseSessionToken(token);
}

export type AdminApiAccessResult =
  | { readonly ok: true; readonly session: AdminSession }
  | { readonly ok: false; readonly response: NextResponse };

/**
 * Enforces authentication and role authorization on admin API handlers.
 * - `scope: 'full'` allows only ADMIN / MANAGER (blocks BLOG_EDITOR with 403).
 * - `scope: 'blog'` allows ADMIN / MANAGER / BLOG_EDITOR.
 * - Blocks sessions with `mustChangePassword=true` unless `allowMustChangePassword` is true.
 */
export async function requireAdminApiAccess(
  request: CookieRequestLike,
  scope: 'full' | 'blog',
  options?: { readonly allowMustChangePassword?: boolean },
): Promise<AdminApiAccessResult> {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 }),
    };
  }

  if (session.mustChangePassword && !options?.allowMustChangePassword) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          success: false,
          error: 'Potrebna je promena lozinke pri prvoj prijavi.',
          code: 'MUST_CHANGE_PASSWORD',
        },
        { status: 403 },
      ),
    };
  }

  if (scope === 'full' && !canAccessFullAdmin(session.role)) {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: 'Forbidden: nemate dozvolu za ovu administrativnu akciju.' },
        { status: 403 },
      ),
    };
  }

  if (scope === 'blog' && !canAccessBlog(session.role)) {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: 'Forbidden' },
        { status: 403 },
      ),
    };
  }

  return { ok: true, session };
}

/**
 * Legacy boolean auth helper preserved for existing callers/tests.
 */
export async function isAdminRequestAuthenticated(
  request: CookieRequestLike,
): Promise<boolean> {
  const session = await getSessionFromRequest(request);
  return Boolean(session);
}

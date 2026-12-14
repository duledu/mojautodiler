import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_COOKIE,
  SESSION_MAX_AGE,
  createSessionToken,
  requireAdminApiAccess,
  type AdminSessionRole,
} from '@/lib/admin-auth';
import {
  MIN_PASSWORD_LENGTH,
  hashPassword,
  verifyPassword,
} from '@/lib/password-hash';
import { prisma } from '@/lib/prisma';

export async function POST(request: NextRequest) {
  const access = await requireAdminApiAccess(request, 'blog', {
    allowMustChangePassword: true,
  });
  if (!access.ok) return access.response;

  const { session } = access;
  if (!session.userId || !process.env.DATABASE_URL) {
    return NextResponse.json(
      {
        success: false,
        error: 'Promena lozinke je dostupna samo za naloge u bazi podataka.',
      },
      { status: 400 },
    );
  }

  let currentPassword = '';
  let newPassword = '';
  try {
    const body = (await request.json()) as {
      currentPassword?: unknown;
      newPassword?: unknown;
    };
    currentPassword = String(body.currentPassword ?? '');
    newPassword = String(body.newPassword ?? '');
  } catch {
    return NextResponse.json(
      { success: false, error: 'Nevalidan JSON format zahteva.' },
      { status: 400 },
    );
  }

  if (!currentPassword || !newPassword) {
    return NextResponse.json(
      { success: false, error: 'Trenutna i nova lozinka su obavezne.' },
      { status: 400 },
    );
  }

  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    return NextResponse.json(
      {
        success: false,
        error: `Nova lozinka mora imati najmanje ${MIN_PASSWORD_LENGTH} karaktera.`,
      },
      { status: 422 },
    );
  }

  if (newPassword === currentPassword) {
    return NextResponse.json(
      {
        success: false,
        error: 'Nova lozinka mora biti različita od trenutne lozinke.',
      },
      { status: 422 },
    );
  }

  const dbUser = await prisma.adminUser.findUnique({
    where: { id: session.userId },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      passwordHash: true,
    },
  });

  if (!dbUser) {
    return NextResponse.json({ success: false, error: 'Nalog nije pronađen.' }, { status: 404 });
  }

  const validCurrent = await verifyPassword(currentPassword, dbUser.passwordHash);
  if (!validCurrent) {
    return NextResponse.json(
      { success: false, error: 'Trenutna lozinka nije ispravna.' },
      { status: 401 },
    );
  }

  const nextHash = await hashPassword(newPassword);
  await prisma.adminUser.update({
    where: { id: dbUser.id },
    data: {
      passwordHash: nextHash,
      mustChangePassword: false,
      passwordUpdatedAt: new Date(),
    },
  });

  const role = dbUser.role as AdminSessionRole;
  const freshToken = await createSessionToken({
    userId: dbUser.id,
    email: dbUser.email,
    name: dbUser.name?.trim() || session.name,
    role,
    mustChangePassword: false,
  });

  const redirectTo = role === 'BLOG_EDITOR' ? '/sr/admin/blog' : '/sr/admin';
  const response = NextResponse.json({
    success: true,
    mustChangePassword: false,
    redirectTo,
  });

  response.cookies.set(ADMIN_COOKIE, freshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: SESSION_MAX_AGE,
    path: '/',
  });

  return response;
}

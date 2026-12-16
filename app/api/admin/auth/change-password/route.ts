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

export interface ChangePasswordDbUser {
  readonly id: string;
  readonly email: string;
  readonly name: string | null;
  readonly role: string;
  readonly passwordHash: string;
}

export interface AdminChangePasswordDeps {
  readonly hasDatabase?: boolean;
  readonly findUserById?: (id: string) => Promise<ChangePasswordDbUser | null>;
  readonly updateUserById?: (
    id: string,
    data: { passwordHash: string; mustChangePassword: boolean; passwordUpdatedAt: Date },
  ) => Promise<void>;
}

const AUTH_NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

export async function handleAdminChangePasswordPost(
  request: NextRequest,
  deps?: AdminChangePasswordDeps,
) {
  const access = await requireAdminApiAccess(request, 'blog', {
    allowMustChangePassword: true,
  });
  if (!access.ok) return access.response;

  const { session } = access;
  const hasDb = deps?.hasDatabase ?? Boolean(process.env.DATABASE_URL);
  if (!session.userId || !hasDb) {
    return NextResponse.json(
      {
        success: false,
        error: 'Promena lozinke je dostupna samo za naloge u bazi podataka.',
      },
      { status: 400, headers: AUTH_NO_STORE_HEADERS },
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
      { status: 400, headers: AUTH_NO_STORE_HEADERS },
    );
  }

  if (!currentPassword || !newPassword) {
    return NextResponse.json(
      { success: false, error: 'Trenutna i nova lozinka su obavezne.' },
      { status: 400, headers: AUTH_NO_STORE_HEADERS },
    );
  }

  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    return NextResponse.json(
      {
        success: false,
        error: `Nova lozinka mora imati najmanje ${MIN_PASSWORD_LENGTH} karaktera.`,
      },
      { status: 422, headers: AUTH_NO_STORE_HEADERS },
    );
  }

  if (newPassword === currentPassword) {
    return NextResponse.json(
      {
        success: false,
        error: 'Nova lozinka mora biti različita od trenutne lozinke.',
      },
      { status: 422, headers: AUTH_NO_STORE_HEADERS },
    );
  }

  const findUserById =
    deps?.findUserById ??
    ((id: string) =>
      prisma.adminUser.findUnique({
        where: { id },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          passwordHash: true,
        },
      }));

  const dbUser = await findUserById(session.userId);

  if (!dbUser) {
    return NextResponse.json(
      { success: false, error: 'Nalog nije pronađen.' },
      { status: 404, headers: AUTH_NO_STORE_HEADERS },
    );
  }

  const validCurrent = await verifyPassword(currentPassword, dbUser.passwordHash);
  if (!validCurrent) {
    return NextResponse.json(
      { success: false, error: 'Trenutna lozinka nije ispravna.' },
      { status: 401, headers: AUTH_NO_STORE_HEADERS },
    );
  }

  const nextHash = await hashPassword(newPassword);
  const updateData = {
    passwordHash: nextHash,
    mustChangePassword: false,
    passwordUpdatedAt: new Date(),
  };

  if (deps?.updateUserById) {
    await deps.updateUserById(dbUser.id, updateData);
  } else {
    await prisma.adminUser.update({
      where: { id: dbUser.id },
      data: updateData,
    });
  }

  const role = dbUser.role as AdminSessionRole;
  const freshToken = await createSessionToken({
    userId: dbUser.id,
    email: dbUser.email,
    name: dbUser.name?.trim() || session.name,
    role,
    mustChangePassword: false,
  });

  const redirectTo = role === 'BLOG_EDITOR' ? '/sr/admin/blog' : '/sr/admin';
  const response = NextResponse.json(
    {
      success: true,
      mustChangePassword: false,
      redirectTo,
    },
    { headers: AUTH_NO_STORE_HEADERS },
  );

  response.cookies.set(ADMIN_COOKIE, freshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: SESSION_MAX_AGE,
    path: '/',
  });

  return response;
}

export async function POST(request: NextRequest) {
  return handleAdminChangePasswordPost(request);
}

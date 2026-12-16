import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/admin-auth';
import { prisma } from '@/lib/prisma';

const AUTH_NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

export async function GET(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized' },
      { status: 401, headers: AUTH_NO_STORE_HEADERS },
    );
  }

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
      if (!dbUser) {
        return NextResponse.json(
          { success: false, error: 'Unauthorized' },
          { status: 401, headers: AUTH_NO_STORE_HEADERS },
        );
      }
      return NextResponse.json(
        {
          success: true,
          user: {
            id: dbUser.id,
            email: dbUser.email,
            name: dbUser.name?.trim() || session.name,
            role: dbUser.role,
            mustChangePassword: dbUser.mustChangePassword,
          },
        },
        { headers: AUTH_NO_STORE_HEADERS },
      );
    } catch {
      // Fallback to token claims
    }
  }

  return NextResponse.json(
    {
      success: true,
      user: {
        id: session.userId ?? null,
        email: session.email,
        name: session.name,
        role: session.role,
        mustChangePassword: Boolean(session.mustChangePassword),
      },
    },
    { headers: AUTH_NO_STORE_HEADERS },
  );
}

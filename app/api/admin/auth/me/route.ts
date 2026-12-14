import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/admin-auth';
import { prisma } from '@/lib/prisma';

export async function GET(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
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
        return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
      }
      return NextResponse.json({
        success: true,
        user: {
          id: dbUser.id,
          email: dbUser.email,
          name: dbUser.name?.trim() || session.name,
          role: dbUser.role,
          mustChangePassword: dbUser.mustChangePassword,
        },
      });
    } catch {
      // Fallback to token claims
    }
  }

  return NextResponse.json({
    success: true,
    user: {
      id: session.userId ?? null,
      email: session.email,
      name: session.name,
      role: session.role,
      mustChangePassword: Boolean(session.mustChangePassword),
    },
  });
}

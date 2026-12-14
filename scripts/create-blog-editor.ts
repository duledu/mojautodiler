import { PrismaClient } from '@prisma/client';
import { hashPassword, MIN_PASSWORD_LENGTH } from '../lib/password-hash';

const DEFAULT_BLOG_EDITOR_EMAIL = 'blog@test.com';
const DEFAULT_BLOG_EDITOR_NAME = 'Urednik Auto magazina';

export interface CreateBlogEditorOptions {
  readonly email?: string;
  readonly initialPassword?: string;
  readonly name?: string;
}

export class BlogEditorAlreadyExistsError extends Error {
  constructor(email: string) {
    super(`Nalog sa email adresom "${email}" vec postoji u bazi.`);
    this.name = 'BlogEditorAlreadyExistsError';
  }
}

export async function createBlogEditorAccount(
  prisma: PrismaClient,
  options: CreateBlogEditorOptions = {},
): Promise<{ id: string; email: string; role: string; mustChangePassword: boolean }> {
  const email = (options.email ?? DEFAULT_BLOG_EDITOR_EMAIL).trim().toLowerCase();
  const initialPassword = options.initialPassword ?? '';
  const name = (options.name ?? DEFAULT_BLOG_EDITOR_NAME).trim() || DEFAULT_BLOG_EDITOR_NAME;

  if (!email || !email.includes('@')) {
    throw new Error('Nevalidna email adresa za BLOG_EDITOR nalog.');
  }

  if (!initialPassword || initialPassword.length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      `BLOG_EDITOR_INITIAL_PASSWORD je obavezna i mora imati najmanje ${MIN_PASSWORD_LENGTH} karaktera.`,
    );
  }

  const existing = await prisma.adminUser.findUnique({
    where: { email },
    select: { id: true },
  });

  if (existing) {
    throw new BlogEditorAlreadyExistsError(email);
  }

  const passwordHash = await hashPassword(initialPassword);
  const created = await prisma.adminUser.create({
    data: {
      email,
      passwordHash,
      name,
      role: 'BLOG_EDITOR',
      mustChangePassword: true,
    },
    select: {
      id: true,
      email: true,
      role: true,
      mustChangePassword: true,
    },
  });

  return created;
}

async function runCli(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    console.error('Greska: DATABASE_URL nije podesen.');
    process.exit(1);
  }

  const email = process.env.BLOG_EDITOR_EMAIL?.trim().toLowerCase() || DEFAULT_BLOG_EDITOR_EMAIL;
  const initialPassword = process.env.BLOG_EDITOR_INITIAL_PASSWORD ?? '';
  const name = process.env.BLOG_EDITOR_NAME?.trim() || DEFAULT_BLOG_EDITOR_NAME;

  const prisma = new PrismaClient();
  try {
    const account = await createBlogEditorAccount(prisma, {
      email,
      initialPassword,
      name,
    });
    console.info(
      `Kreiran BLOG_EDITOR nalog: email=${account.email}, role=${account.role}, mustChangePassword=${account.mustChangePassword}`,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Nepoznata greska pri kreiranju naloga.';
    console.error(message);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

const isDirectEntry =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/create-blog-editor.ts');

if (isDirectEntry) {
  void runCli();
}

import { createRequire } from 'node:module';

export class LeadTestIsolationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LeadTestIsolationError';
  }
}

export const SAFE_TEST_ENV = {
  ZOHO_SMTP_HOST: '127.0.0.1',
  ZOHO_SMTP_PORT: '1025',
  ZOHO_SMTP_USER: 'test-smtp@mojautodiler.test',
  ZOHO_SMTP_PASS: 'local-test-only',
  CONTACT_EMAIL: 'test-leads@mojautodiler.test',
  DATABASE_URL: 'postgresql://isolated:test@127.0.0.1:5432/mojautodiler_test',
} as const;

export interface CapturedTestEmail {
  readonly id: string;
  readonly to: string;
  readonly from: string;
  readonly replyTo: string | null;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
  readonly attachmentsCount: number;
  readonly transportHost: string | null;
  readonly transportPort: number | null;
  readonly capturedAt: string;
}

type MailGlobalState = typeof globalThis & {
  __madTestMailbox?: CapturedTestEmail[];
  __madLocalMailboxInstalled?: boolean;
};

const mailState = globalThis as MailGlobalState;
if (!mailState.__madTestMailbox) {
  mailState.__madTestMailbox = [];
}

export function isLoopbackHost(host: string): boolean {
  const clean = host.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!clean) return false;
  return (
    clean === '127.0.0.1' ||
    clean === 'localhost' ||
    clean === '::1' ||
    clean.endsWith('.local') ||
    clean.endsWith('.test')
  );
}

export function isProductionSmtpHost(host?: string | null): boolean {
  const clean = (host ?? '').trim();
  if (!clean) return false;
  return !isLoopbackHost(clean);
}

function extractRecipientAddresses(toValue: unknown): string[] {
  if (!toValue) return [];
  if (typeof toValue === 'string') {
    return toValue
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (Array.isArray(toValue)) {
    return toValue.flatMap((entry) => extractRecipientAddresses(entry));
  }
  if (typeof toValue === 'object' && 'address' in toValue) {
    const addr = (toValue as { address?: unknown }).address;
    return typeof addr === 'string' && addr.trim() ? [addr.trim()] : [];
  }
  return [];
}

export function isProductionRecipient(recipient?: unknown): boolean {
  const addresses = extractRecipientAddresses(recipient);
  return addresses.some((addr) => {
    const clean = addr.toLowerCase();
    return clean.includes('@mojautodiler.com') || clean.endsWith('.mojautodiler.com');
  });
}

export function isProductionDatabaseUrl(url?: string | null): boolean {
  const clean = (url ?? '').trim();
  if (!clean) return false;
  try {
    const parsed = new URL(clean);
    return !isLoopbackHost(parsed.hostname);
  } catch {
    return true;
  }
}

export function assertSafeTestEnvironment(env: NodeJS.ProcessEnv = process.env): void {
  const violations: string[] = [];

  if (isProductionSmtpHost(env.ZOHO_SMTP_HOST)) {
    violations.push(`ZOHO_SMTP_HOST="${env.ZOHO_SMTP_HOST}" points to a non-loopback SMTP server.`);
  }
  if (isProductionRecipient(env.CONTACT_EMAIL)) {
    violations.push(`CONTACT_EMAIL="${env.CONTACT_EMAIL}" targets a production domain recipient.`);
  }
  if (isProductionDatabaseUrl(env.DATABASE_URL)) {
    let dbHost = '(unparseable)';
    try {
      dbHost = new URL((env.DATABASE_URL ?? '').trim()).hostname || dbHost;
    } catch {
      // keep redacted placeholder
    }
    violations.push(`DATABASE_URL host="${dbHost}" points to a non-loopback database.`);
  }

  if (violations.length > 0) {
    throw new LeadTestIsolationError(
      `[lead-test-guard] Refusing to start isolated lead tests against production configuration:\n- ${violations.join('\n- ')}`,
    );
  }
}

export function applyDefaultSafeTestEnv(env: NodeJS.ProcessEnv = process.env): void {
  assertSafeTestEnvironment(env);
  for (const [key, value] of Object.entries(SAFE_TEST_ENV)) {
    if (!env[key] || !env[key]!.trim()) {
      env[key] = value;
    }
  }
}

export function getCapturedTestEmails(): CapturedTestEmail[] {
  return [...(mailState.__madTestMailbox ?? [])];
}

export function clearCapturedTestEmails(): void {
  if (mailState.__madTestMailbox) {
    mailState.__madTestMailbox.length = 0;
  }
}

export function isLocalTestMailboxInstalled(): boolean {
  return Boolean(mailState.__madLocalMailboxInstalled);
}

export function installLocalTestMailbox(): void {
  if (mailState.__madLocalMailboxInstalled) return;

  const req = createRequire(import.meta.url);
  const nodemailer = req('nodemailer') as {
    createTransport: (opts?: Record<string, unknown>) => {
      sendMail: (mailOptions: Record<string, unknown>) => Promise<{
        messageId: string;
        accepted: string[];
        rejected: string[];
        response: string;
      }>;
    };
  };

  nodemailer.createTransport = (transportOpts: Record<string, unknown> = {}) => {
    const host = typeof transportOpts.host === 'string' ? transportOpts.host : '';
    const port = typeof transportOpts.port === 'number' ? transportOpts.port : Number(transportOpts.port || 0) || null;

    if (isProductionSmtpHost(host)) {
      throw new LeadTestIsolationError(
        `[lead-test-guard] Blocked nodemailer.createTransport for non-loopback SMTP host "${host}".`,
      );
    }

    return {
      sendMail: async (mailOptions: Record<string, unknown>) => {
        if (isProductionRecipient(mailOptions.to)) {
          throw new LeadTestIsolationError(
            `[lead-test-guard] Blocked sendMail to production recipient "${String(mailOptions.to)}".`,
          );
        }

        const mailbox = (mailState.__madTestMailbox ??= []);
        const id = `test-mailbox-${mailbox.length + 1}`;
        const toText = extractRecipientAddresses(mailOptions.to).join(', ') || String(mailOptions.to ?? '');
        const entry: CapturedTestEmail = {
          id,
          to: toText,
          from: String(mailOptions.from ?? ''),
          replyTo: mailOptions.replyTo ? String(mailOptions.replyTo) : null,
          subject: String(mailOptions.subject ?? ''),
          text: String(mailOptions.text ?? ''),
          html: String(mailOptions.html ?? ''),
          attachmentsCount: Array.isArray(mailOptions.attachments) ? mailOptions.attachments.length : 0,
          transportHost: host || null,
          transportPort: port,
          capturedAt: new Date().toISOString(),
        };
        mailbox.push(entry);

        return {
          messageId: `<${id}@mojautodiler.test>`,
          accepted: toText ? [toText] : [],
          rejected: [],
          response: '250 2.0.0 Local test mailbox capture',
        };
      },
    };
  };

  mailState.__madLocalMailboxInstalled = true;
}

export interface InMemoryLeadRow {
  id: string;
  type: string;
  name: string;
  phone: string;
  email: string | null;
  message: string;
  status: 'NEW' | 'CONTACTED' | 'CLOSED';
  source: string;
  intent: string;
  preferredContactChannel: string;
  vehicleId: string | null;
  vehicleTitle: string | null;
  dealerId: string | null;
  dealerName: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  attribution: string | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export function installInMemoryLeadPrisma(prismaClient: {
  lead: {
    findFirst: (args?: { where?: Record<string, unknown> }) => Promise<InMemoryLeadRow | null>;
    create: (args: { data: Record<string, unknown> }) => Promise<InMemoryLeadRow>;
    findMany: (args?: Record<string, unknown>) => Promise<InMemoryLeadRow[]>;
  };
}) {
  const origFindFirst = prismaClient.lead.findFirst;
  const origCreate = prismaClient.lead.create;
  const origFindMany = prismaClient.lead.findMany;
  const rows: InMemoryLeadRow[] = [];

  prismaClient.lead.findFirst = async (args) => {
    const w = (args?.where ?? {}) as {
      vehicleId?: string;
      intent?: string;
      ipAddress?: string;
      userAgent?: string;
      createdAt?: { gte?: Date };
    };
    const sinceMs = w.createdAt?.gte instanceof Date ? w.createdAt.gte.getTime() : 0;
    const match = rows
      .filter((r) => {
        if (r.deletedAt) return false;
        if (w.vehicleId && r.vehicleId !== w.vehicleId) return false;
        if (w.intent && r.intent !== w.intent) return false;
        if (w.ipAddress && r.ipAddress !== w.ipAddress) return false;
        if (w.userAgent && r.userAgent !== w.userAgent) return false;
        if (sinceMs && r.createdAt.getTime() < sinceMs) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
    return match ?? null;
  };

  prismaClient.lead.create = async (args) => {
    const now = new Date();
    const d = args.data;
    const created: InMemoryLeadRow = {
      id: `isolated-crm-lead-${rows.length + 1}`,
      type: String(d.type ?? 'contact'),
      name: String(d.name ?? ''),
      phone: String(d.phone ?? ''),
      email: d.email ? String(d.email) : null,
      message: String(d.message ?? ''),
      status: (d.status as InMemoryLeadRow['status']) ?? 'NEW',
      source: String(d.source ?? 'web'),
      intent: String(d.intent ?? 'general_inquiry'),
      preferredContactChannel: String(d.preferredContactChannel ?? 'web'),
      vehicleId: d.vehicleId ? String(d.vehicleId) : null,
      vehicleTitle: d.vehicleTitle ? String(d.vehicleTitle) : null,
      dealerId: d.dealerId ? String(d.dealerId) : null,
      dealerName: d.dealerName ? String(d.dealerName) : null,
      ipAddress: d.ipAddress ? String(d.ipAddress) : null,
      userAgent: d.userAgent ? String(d.userAgent) : null,
      attribution: d.attribution ? String(d.attribution) : null,
      notes: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    rows.push(created);
    return created;
  };

  prismaClient.lead.findMany = async () =>
    rows
      .filter((r) => !r.deletedAt)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  return {
    rows,
    clear: () => {
      rows.length = 0;
    },
    restore: () => {
      prismaClient.lead.findFirst = origFindFirst;
      prismaClient.lead.create = origCreate;
      prismaClient.lead.findMany = origFindMany;
    },
  };
}

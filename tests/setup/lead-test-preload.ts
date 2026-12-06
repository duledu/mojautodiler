import {
  applyDefaultSafeTestEnv,
  installLocalTestMailbox,
} from './lead-test-guard';

// Must run BEFORE any application module (`lib/mail.ts`, `app/api/leads/route.ts`,
// `lib/prisma.ts`) is imported, so production SMTP or Neon DB credentials are
// rejected immediately and nodemailer is intercepted prior to module initialization.
applyDefaultSafeTestEnv(process.env);
installLocalTestMailbox();

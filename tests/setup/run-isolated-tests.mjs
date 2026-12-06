import { spawnSync } from 'node:child_process';

const SAFE_DEFAULTS = {
  ZOHO_SMTP_HOST: '127.0.0.1',
  ZOHO_SMTP_PORT: '1025',
  ZOHO_SMTP_USER: 'test-smtp@mojautodiler.test',
  ZOHO_SMTP_PASS: 'local-test-only',
  CONTACT_EMAIL: 'test-leads@mojautodiler.test',
  DATABASE_URL: 'postgresql://isolated:test@127.0.0.1:5432/mojautodiler_test',
};

const childEnv = { ...process.env };
for (const [key, value] of Object.entries(SAFE_DEFAULTS)) {
  if (!childEnv[key] || !childEnv[key].trim()) {
    childEnv[key] = value;
  }
}

const extraArgs = process.argv.slice(2);
const testTargets = extraArgs.length > 0 ? extraArgs : ['tests/lead-isolation.test.ts'];

const result = spawnSync(
  process.execPath,
  [
    '--import',
    'tsx',
    '--import',
    './tests/setup/lead-test-preload.ts',
    '--test',
    ...testTargets,
  ],
  {
    stdio: 'inherit',
    env: childEnv,
  },
);

process.exit(result.status ?? 1);

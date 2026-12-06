import './setup/lead-test-preload';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { NextRequest } from 'next/server';
import { prisma } from '../lib/prisma';
import {
  LeadTestIsolationError,
  SAFE_TEST_ENV,
  assertSafeTestEnvironment,
  clearCapturedTestEmails,
  getCapturedTestEmails,
  installInMemoryLeadPrisma,
  installLocalTestMailbox,
  isLocalTestMailboxInstalled,
  isProductionDatabaseUrl,
  isProductionRecipient,
  isProductionSmtpHost,
} from './setup/lead-test-guard';

const req = createRequire(import.meta.url);

describe('Lead Test Isolation & Local Test Mailbox Guard', () => {
  test('preload installs local test mailbox and safe non-production env before app modules load', () => {
    assert.equal(isLocalTestMailboxInstalled(), true);
    assert.equal(process.env.ZOHO_SMTP_HOST, SAFE_TEST_ENV.ZOHO_SMTP_HOST);
    assert.equal(process.env.CONTACT_EMAIL, SAFE_TEST_ENV.CONTACT_EMAIL);
    assert.doesNotThrow(() => assertSafeTestEnvironment(process.env));
  });

  test('fail-closed validators reject Zoho SMTP, production recipient, and Neon DB hosts', () => {
    assert.equal(isProductionSmtpHost('smtp.zoho.eu'), true);
    assert.equal(isProductionSmtpHost('smtp.zoho.com'), true);
    assert.equal(isProductionSmtpHost('127.0.0.1'), false);
    assert.equal(isProductionSmtpHost('localhost'), false);

    assert.equal(isProductionRecipient('info@mojautodiler.com'), true);
    assert.equal(isProductionRecipient('INFO@MOJAUTODILER.COM'), true);
    assert.equal(isProductionRecipient('test-leads@mojautodiler.test'), false);

    assert.equal(
      isProductionDatabaseUrl('postgresql://user:pass@ep-square-mountain-123.eu-central-1.aws.neon.tech/neondb'),
      true,
    );
    assert.equal(
      isProductionDatabaseUrl('postgresql://isolated:test@127.0.0.1:5432/mojautodiler_test'),
      false,
    );

    assert.throws(
      () =>
        assertSafeTestEnvironment({
          ZOHO_SMTP_HOST: 'smtp.zoho.eu',
          CONTACT_EMAIL: 'info@mojautodiler.com',
          DATABASE_URL: 'postgresql://u:p@ep-prod.eu-central-1.aws.neon.tech/neondb',
        }),
      LeadTestIsolationError,
    );
  });

  test('transport-level guard blocks production SMTP hosts and @mojautodiler.com recipients', async () => {
    installLocalTestMailbox();
    const nodemailer = req('nodemailer') as {
      createTransport: (opts: Record<string, unknown>) => {
        sendMail: (mail: Record<string, unknown>) => Promise<unknown>;
      };
    };

    assert.throws(
      () => nodemailer.createTransport({ host: 'smtp.zoho.eu', port: 465, secure: true }),
      LeadTestIsolationError,
    );

    const safeTransport = nodemailer.createTransport({ host: '127.0.0.1', port: 1025 });
    await assert.rejects(
      () =>
        safeTransport.sendMail({
          to: 'info@mojautodiler.com',
          from: 'test@mojautodiler.test',
          subject: 'Blocked recipient',
          text: 'Must never pass',
        }),
      LeadTestIsolationError,
    );
  });

  test('preload load order aborts before lib/mail.ts when run with production env or .env.local', () => {
    const runWithEnv = (envOverrides: Record<string, string>, extraNodeArgs: string[] = []) => {
      const cleanEnv: NodeJS.ProcessEnv = { ...process.env };
      delete cleanEnv.ZOHO_SMTP_HOST;
      delete cleanEnv.ZOHO_SMTP_PORT;
      delete cleanEnv.ZOHO_SMTP_USER;
      delete cleanEnv.ZOHO_SMTP_PASS;
      delete cleanEnv.CONTACT_EMAIL;
      delete cleanEnv.DATABASE_URL;
      Object.assign(cleanEnv, envOverrides);

      return spawnSync(
        process.execPath,
        [
          ...extraNodeArgs,
          '--import',
          'tsx',
          '--import',
          './tests/setup/lead-test-preload.ts',
          '--input-type=module',
          '-e',
          'await import("./lib/mail.ts"); console.log("SHOULD_NOT_REACH");',
        ],
        {
          env: cleanEnv,
          encoding: 'utf8',
        },
      );
    };

    for (const badEnv of [
      { ZOHO_SMTP_HOST: 'smtp.zoho.eu' },
      { CONTACT_EMAIL: 'info@mojautodiler.com' },
      { DATABASE_URL: 'postgresql://u:p@ep-prod.eu-central-1.aws.neon.tech/neondb' },
    ]) {
      const res = runWithEnv(badEnv);
      assert.notEqual(res.status, 0);
      assert.ok(res.stderr.includes('LeadTestIsolationError'));
      assert.equal(res.stdout.includes('SHOULD_NOT_REACH'), false);
    }

    if (existsSync('.env.local')) {
      const envFileRes = runWithEnv({}, ['--env-file=.env.local']);
      assert.notEqual(envFileRes.status, 0);
      assert.ok(envFileRes.stderr.includes('LeadTestIsolationError'));
      assert.equal(envFileRes.stdout.includes('SHOULD_NOT_REACH'), false);
    }
  });

  test('/api/leads + lib/mail deliver 1 CRM row and 1 test-mailbox email per contact action with dedup intact', async () => {
    clearCapturedTestEmails();
    const crm = installInMemoryLeadPrisma(
      prisma as unknown as Parameters<typeof installInMemoryLeadPrisma>[0],
    );

    try {
      const { POST: postLead } = await import('../app/api/leads/route');

      const postJson = (body: Record<string, unknown>, ip: string) =>
        postLead(
          new NextRequest('http://127.0.0.1:3098/api/leads', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-forwarded-for': ip,
              'user-agent': 'isolated-lead-test/1.0',
            },
            body: JSON.stringify(body),
          }),
        );

      // 1. Phone CTA
      const phoneRes = await postJson(
        {
          type: 'inquiry',
          name: 'Kontakt akcija',
          phone: '+38163111222',
          message: 'phone_call: Test BMW 520d',
          intent: 'phone_call',
          preferredContactChannel: 'phone',
          vehicleId: 'iso-veh-phone',
          vehicleTitle: 'Test BMW 520d',
        },
        '127.0.10.1',
      );
      assert.equal(phoneRes.status, 201);

      // 2. Viber CTA + repeat within dedup window -> 201 then 200 deduplicated
      const viberPayload = {
        type: 'inquiry',
        name: 'Kontakt akcija',
        phone: '+38163111222',
        message: 'viber_click: Test Audi A4',
        intent: 'viber_click',
        preferredContactChannel: 'viber',
        vehicleId: 'iso-veh-viber',
        vehicleTitle: 'Test Audi A4',
      };
      const viberRes1 = await postJson(viberPayload, '127.0.10.2');
      const viberRes2 = await postJson(viberPayload, '127.0.10.2');
      const viberJson2 = (await viberRes2.json()) as { deduplicated?: boolean };
      assert.equal(viberRes1.status, 201);
      assert.equal(viberRes2.status, 200);
      assert.equal(viberJson2.deduplicated, true);

      // 3. WhatsApp CTA
      const waRes = await postJson(
        {
          type: 'inquiry',
          name: 'Kontakt akcija',
          phone: '+38163111222',
          message: 'whatsapp_click: Test Passat B8',
          intent: 'whatsapp_click',
          preferredContactChannel: 'whatsapp',
          vehicleId: 'iso-veh-wa',
          vehicleTitle: 'Test Passat B8',
        },
        '127.0.10.3',
      );
      assert.equal(waRes.status, 201);

      // 4. Vehicle Inquiry Form + repeat within 60s
      const formPayload = {
        type: 'inquiry',
        name: 'Marko Izolovani',
        phone: '+38164111222',
        email: 'marko@mojautodiler.test',
        message: 'Izolovani upit sa forme vozila.',
        intent: 'general_inquiry',
        preferredContactChannel: 'email',
        vehicleId: 'iso-veh-form',
        vehicleTitle: 'Test Golf 7',
      };
      const formRes1 = await postJson(formPayload, '127.0.10.4');
      const formRes2 = await postJson(formPayload, '127.0.10.4');
      const formJson2 = (await formRes2.json()) as { deduplicated?: boolean };
      assert.equal(formRes1.status, 201);
      assert.equal(formRes2.status, 200);
      assert.equal(formJson2.deduplicated, true);

      // 5. General Contact Form (/sr/contact multipart/form-data)
      const fd = new FormData();
      fd.append('type', 'contact');
      fd.append('name', 'Jelena Kontakt');
      fd.append('phone', '+38164333444');
      fd.append('email', 'jelena@mojautodiler.test');
      fd.append('message', 'Poruka sa kontakt stranice u lokalnom sanducetu.');
      fd.append('intent', 'general_inquiry');
      fd.append('preferredContactChannel', 'email');
      const contactRes = await postLead(
        new NextRequest('http://127.0.0.1:3098/api/leads', {
          method: 'POST',
          headers: {
            'x-forwarded-for': '127.0.10.5',
            'user-agent': 'isolated-lead-test/1.0',
          },
          body: fd,
        }),
      );
      assert.equal(contactRes.status, 201);

      // 5 non-duplicate actions => exactly 5 CRM records and 5 local test mailbox emails
      assert.equal(crm.rows.length, 5);
      const mailbox = getCapturedTestEmails();
      assert.equal(mailbox.length, 5);

      for (const email of mailbox) {
        assert.equal(email.to, 'test-leads@mojautodiler.test');
        assert.equal(email.transportHost, '127.0.0.1');
        assert.equal(email.transportPort, 1025);
      }
      assert.deepEqual(
        mailbox.map((e) => e.subject),
        [
          'Nova upita za vozilo: Test BMW 520d',
          'Nova upita za vozilo: Test Audi A4',
          'Nova upita za vozilo: Test Passat B8',
          'Nova upita za vozilo: Test Golf 7',
          'Nova kontakt poruka — Moj Auto Diler',
        ],
      );
    } finally {
      crm.restore();
      clearCapturedTestEmails();
    }
  });
});

import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { NextRequest } from 'next/server';

import { ADMIN_COOKIE, createSessionToken } from '../lib/admin-auth';
import { handleAdminDealerPut } from '../app/api/admin/dealers/[id]/route';
import { handleAdminDealersGet, handleAdminDealersPost } from '../app/api/admin/dealers/route';
import type { DealerInput } from '../lib/db/dealers';
import type { Dealer } from '../types/vehicle';

function makeRequest(
  url: string,
  options: { method?: string; cookie?: string; body?: unknown } = {},
): NextRequest {
  const headers = new Headers();
  if (options.cookie) headers.set('cookie', options.cookie);
  let body: string | undefined;
  if (options.body !== undefined) {
    headers.set('content-type', 'application/json');
    body = JSON.stringify(options.body);
  }
  return new NextRequest(url, {
    method: options.method ?? 'GET',
    headers,
    body,
  });
}

function makeSampleDealer(overrides: Partial<Dealer> = {}): Dealer {
  return {
    id: 'dealer-1',
    name: 'AUTO HENCO-J',
    slug: 'auto-henco-j',
    phone: '+38163 189 2800',
    location: 'Presevo Srbija',
    description:
      'Dugačak opis auto placa sa mnogo detalja o uvozu iz Švajcarske, Francuske, Nemačke, Holandije i Belgije kako bi se proverilo da se dugmad ne preklapaju ni pri dužem tekstu.',
    isVerified: true,
    status: 'active',
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
    ...overrides,
  };
}

describe('Admin Dealers RBAC & API Validation', () => {
  test('denies unauthenticated (401) and BLOG_EDITOR (403) requests across GET/POST/PUT', async () => {
    const editorToken = await createSessionToken({
      role: 'BLOG_EDITOR',
      email: 'blog@test.com',
      mustChangePassword: false,
    });
    const editorCookie = `${ADMIN_COOKIE}=${editorToken}`;

    assert.equal((await handleAdminDealersGet(makeRequest('http://localhost/api/admin/dealers'))).status, 401);
    assert.equal((await handleAdminDealersGet(makeRequest('http://localhost/api/admin/dealers', { cookie: editorCookie }))).status, 403);
    assert.equal(
      (
        await handleAdminDealersPost(
          makeRequest('http://localhost/api/admin/dealers', {
            method: 'POST',
            cookie: editorCookie,
            body: { name: 'Plac', phone: '123', location: 'Niš' },
          }),
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await handleAdminDealerPut(
          makeRequest('http://localhost/api/admin/dealers/dealer-1', {
            method: 'PUT',
            cookie: editorCookie,
            body: { status: 'hidden' },
          }),
          'dealer-1',
        )
      ).status,
      403,
    );
  });

  test('validates required fields and clears optional fields when empty string is sent in PUT', async () => {
    const adminToken = await createSessionToken({ role: 'ADMIN' });
    const adminCookie = `${ADMIN_COOKIE}=${adminToken}`;

    const badPostRes = await handleAdminDealersPost(
      makeRequest('http://localhost/api/admin/dealers', {
        method: 'POST',
        cookie: adminCookie,
        body: { name: 'Plac bez telefona', phone: '   ', location: 'Preševo' },
      }),
    );
    assert.equal(badPostRes.status, 400);

    const badPutRes = await handleAdminDealerPut(
      makeRequest('http://localhost/api/admin/dealers/dealer-1', {
        method: 'PUT',
        cookie: adminCookie,
        body: { name: '   ' },
      }),
      'dealer-1',
    );
    assert.equal(badPutRes.status, 400);

    let capturedUpdate: Partial<DealerInput> | null = null;
    const okPutRes = await handleAdminDealerPut(
      makeRequest('http://localhost/api/admin/dealers/dealer-1', {
        method: 'PUT',
        cookie: adminCookie,
        body: {
          name: 'AUTO HENCO-J',
          phone: '+38163 189 2800',
          location: 'Preševo',
          description: '',
          viber: '   ',
          status: 'hidden',
        },
      }),
      'dealer-1',
      async (id, input) => {
        capturedUpdate = input;
        return makeSampleDealer({ id, status: input.status ?? 'active', description: input.description || undefined });
      },
    );
    assert.equal(okPutRes.status, 200);
    assert.ok(capturedUpdate);
    assert.equal((capturedUpdate as Partial<DealerInput>).description, '');
    assert.equal((capturedUpdate as Partial<DealerInput>).viber, '');
    assert.equal((capturedUpdate as Partial<DealerInput>).status, 'hidden');

    // Status-only toggle works cleanly without requiring name/phone/location
    let togglePayload: Partial<DealerInput> | null = null;
    const toggleRes = await handleAdminDealerPut(
      makeRequest('http://localhost/api/admin/dealers/dealer-1', {
        method: 'PUT',
        cookie: adminCookie,
        body: { status: 'hidden' },
      }),
      'dealer-1',
      async (id, input) => {
        togglePayload = input;
        return makeSampleDealer({ id, status: 'hidden' });
      },
    );
    assert.equal(toggleRes.status, 200);
    assert.deepEqual(togglePayload, { status: 'hidden' });
  });
});

describe('AdminDealersClient Layout & Content Contract', () => {
  test('uses non-overlapping shrink-0 action grid, Sakrij/Prikaži labels, and zero em dashes', async () => {
    const source = await fs.readFile(
      path.join(process.cwd(), 'components/admin/AdminDealersClient.tsx'),
      'utf8',
    );
    assert.equal(source.includes('\u2014'), false, 'AdminDealersClient must contain zero em dashes');
    assert.ok(source.includes('min-w-0 flex-1'), 'Dealer info column must flex-1 cleanly');
    assert.ok(source.includes('grid shrink-0 grid-cols-2'), 'Action buttons wrapper must have shrink-0');
    assert.ok(source.includes('Prikaži'), 'Hidden dealers must expose Prikaži label');
    assert.ok(source.includes('Sakrij'), 'Active dealers must expose Sakrij label');
    assert.equal(
      source.includes('window.innerWidth < 1280'),
      false,
      'AdminDealersClient must not gate scrollIntoView behind window.innerWidth < 1280',
    );
    assert.ok(source.includes('scroll-mt-6'), 'Form panel should apply scroll-mt-6');
    assert.ok(source.includes('scrollIntoView'), 'Edit flow should scroll form panel into view');
    assert.ok(source.includes('focus({ preventScroll: true })'), 'Edit flow should focus name input');
    assert.ok(source.includes('Uređivanje partnera'), 'Form panel should display active edit banner');

    const { default: AdminDealersClient } = await import('../components/admin/AdminDealersClient');
    assert.equal(typeof AdminDealersClient, 'function');
  });

  test('Service Worker bypasses localized admin and Next static chunks, and AdminLayoutShell handles stale chunk recovery', async () => {
    const swSrc = await fs.readFile(path.join(process.cwd(), 'public/sw.js'), 'utf8');
    assert.ok(swSrc.includes("url.pathname.startsWith('/_next/')"));
    assert.ok(swSrc.includes('/^\\/([a-z]{2}\\/)?admin(\\/|$)/'));
    assert.equal(swSrc.includes("  '/sr',\r\n"), false);
    assert.equal(swSrc.includes("  '/sr',\n"), false);

    const shellSrc = await fs.readFile(
      path.join(process.cwd(), 'components/admin/AdminLayoutShell.tsx'),
      'utf8',
    );
    assert.ok(shellSrc.includes('/_next/static/chunks/'));
    assert.ok(shellSrc.includes('mad_admin_chunk_reload_ts'));
  });
});

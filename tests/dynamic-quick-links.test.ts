import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { prisma } from '@/lib/prisma';
import { getActiveCategorySilos, getShowcaseVehicles } from '@/lib/db/vehicles';
import HomepageQuickLinks from '@/components/seo/HomepageQuickLinks';
import { generateMetadata as generateHomeMetadata } from '@/app/[locale]/page';
import InventoryPage, { generateMetadata as generateInventoryMetadata } from '@/app/[locale]/inventory/page';
import { BRAND_SILOS, MODEL_SILOS } from '@/lib/seo/silos';

function makeDbRow(overrides: {
  id: string;
  slug: string;
  title: string;
  brand: string;
  model: string;
  status: 'AVAILABLE' | 'SOLD' | 'HIDDEN' | 'RESERVED';
  tags?: string[];
  featured?: boolean;
}) {
  const now = new Date('2026-12-01T12:00:00.000Z');
  return {
    id: overrides.id,
    slug: overrides.slug,
    title: overrides.title,
    brand: overrides.brand,
    model: overrides.model,
    generation: null,
    year: 2017,
    mileage: 165000,
    price: 16900,
    currency: 'EUR',
    vatMode: 'NONE' as const,
    fuelType: 'dizel',
    transmission: 'automatski',
    drivetrain: 'prednji',
    bodyType: 'limuzina',
    condition: 'polovno',
    engineSize: 1995,
    horsepower: 170,
    kilowatts: 125,
    doors: 5,
    seats: 5,
    color: 'Crna',
    interiorColor: null,
    vin: null,
    registration: null,
    origin: 'Nemačka',
    description: 'Uredno održavano vozilo.',
    dealerNotes: null,
    equipment: [],
    safetyFeatures: [],
    features: [],
    images: ['/test_11.jpg'],
    tags: overrides.tags ?? ['cv:no_vin'],
    videoUrl: null,
    status: overrides.status,
    featured: overrides.featured ?? false,
    showcase: true,
    onSale: false,
    dealerId: null,
    dealer: null,
    contactPhone: null,
    contactViber: null,
    contactName: null,
    createdAt: now,
    updatedAt: now,
  };
}

function build14ActiveBaselineRows() {
  return [
    makeDbRow({ id: 'v1', slug: 'bmw-520d-1', title: 'BMW 520d G30', brand: 'BMW', model: '520d', status: 'AVAILABLE', tags: ['hp_order:1'], featured: true }),
    makeDbRow({ id: 'v2', slug: 'bmw-530d-2', title: 'BMW 530d F10', brand: 'BMW', model: '530d', status: 'AVAILABLE', tags: ['hp_order:2'] }),
    makeDbRow({ id: 'v3', slug: 'bmw-x5-3', title: 'BMW X5 3.0d', brand: 'BMW', model: 'X5', status: 'AVAILABLE', tags: ['hp_order:3'] }),
    makeDbRow({ id: 'v4', slug: 'audi-a4-4', title: 'Audi A4 2.0 TDI', brand: 'Audi', model: 'A4', status: 'AVAILABLE', tags: ['hp_order:4'] }),
    makeDbRow({ id: 'v5', slug: 'audi-q5-5', title: 'Audi Q5 2.0 TDI', brand: 'Audi', model: 'Q5', status: 'AVAILABLE', tags: ['hp_order:5'] }),
    makeDbRow({ id: 'v6', slug: 'opel-insignia-6', title: 'Opel Insignia', brand: 'Opel', model: 'Insignia A facelift', status: 'AVAILABLE', tags: ['hp_order:6'] }),
    makeDbRow({ id: 'v7', slug: 'vw-passat-7', title: 'VW Passat B8', brand: 'Volkswagen', model: 'Passat', status: 'AVAILABLE', tags: ['hp_order:7'] }),
    makeDbRow({ id: 'v8', slug: 'vw-arteon-8', title: 'VW Arteon', brand: 'Volkswagen', model: 'Arteon', status: 'AVAILABLE', tags: ['hp_order:8'] }),
    makeDbRow({ id: 'v9', slug: 'bmw-320d-9', title: 'BMW 320d', brand: 'BMW', model: '320d', status: 'AVAILABLE', tags: ['hp_order:9'] }),
    makeDbRow({ id: 'v10', slug: 'bmw-118d-10', title: 'BMW 118d', brand: 'BMW', model: '118d', status: 'AVAILABLE', tags: ['hp_order:10'] }),
    makeDbRow({ id: 'v11', slug: 'bmw-318d-11', title: 'BMW 318d', brand: 'BMW', model: '318d', status: 'AVAILABLE', tags: ['hp_order:11'] }),
    makeDbRow({ id: 'v12', slug: 'jeep-compass-12', title: 'Jeep Compass', brand: 'Jeep', model: 'Compass', status: 'AVAILABLE', tags: ['hp_order:12'] }),
    // Vehicles 13 and 14 sit outside homepage's 12-vehicle grid:
    makeDbRow({ id: 'v13', slug: 'bmw-520d-xdrive-13', title: 'BMW 520d xDrive', brand: 'BMW', model: '520d xDrive', status: 'AVAILABLE', tags: ['hp_order:13'] }),
    makeDbRow({ id: 'v14', slug: 'polovni-automobili-vw-golf-6-1-6-tdi-uvoz-nemacka', title: 'VW Golf 6 1.6 TDI', brand: 'Volkswagen', model: 'Golf 6', status: 'AVAILABLE', tags: ['hp_order:14'] }),
  ];
}

function extractNavBlock(html: string, ariaLabel: string): string {
  const escaped = ariaLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`<nav[^>]*aria-label="${escaped}"[\\s\\S]*?<\\/nav>`).exec(html);
  return match?.[0] ?? '';
}

describe('Dynamic Quick Links on /sr and /sr/inventory', () => {
  test('uses full active inventory (all 14 vehicles including Golf 6 at hp_order:14) and handles 0 -> 1 -> 0 transitions on /sr and /sr/inventory', async () => {
    const originalFindMany = prisma.vehicle.findMany;
    const originalDatabaseUrl = process.env.DATABASE_URL;

    let memRows = build14ActiveBaselineRows();

    const filterRows = (where?: Record<string, unknown>) =>
      memRows.filter((row) => {
        if (!where) return true;
        if (where.status && row.status !== where.status) return false;
        if (where.featured !== undefined && row.featured !== where.featured) return false;
        return true;
      });

    try {
      process.env.DATABASE_URL = originalDatabaseUrl || 'postgresql://simulated:test@localhost:5432/test';
      (prisma.vehicle as unknown as { findMany: (args?: { where?: Record<string, unknown> }) => Promise<typeof memRows> }).findMany =
        async (args) => filterRows(args?.where);

      // ── STATE A: 14 active vehicles (Golf 6 is #14, outside homepage 12-card grid) ──
      const [showcase12, active0, invHtml0] = await Promise.all([
        getShowcaseVehicles(12),
        getActiveCategorySilos(),
        InventoryPage({ params: Promise.resolve({ locale: 'sr' }) }).then((el) => renderToStaticMarkup(el)),
      ]);
      const homeNav0 = renderToStaticMarkup(
        React.createElement(HomepageQuickLinks, { activeCategories: active0 }),
      );
      const invNav0 = extractNavBlock(invHtml0, 'Pregled po markama i modelima');

      assert.equal(showcase12.length, 12);
      assert.equal(
        showcase12.some((v) => v.slug === 'polovni-automobili-vw-golf-6-1-6-tdi-uvoz-nemacka'),
        false,
        'Homepage 12-vehicle grid excludes hp_order:14 Golf 6',
      );
      assert.ok(homeNav0.includes('href="/sr/model/golf-6"'), '/sr quick links must include Golf 6 from full 14-car inventory');
      assert.ok(invNav0.includes('href="/sr/model/golf-6"'), '/sr/inventory quick links must include Golf 6');

      for (const href of [
        '/sr/cars/bmw',
        '/sr/cars/audi',
        '/sr/cars/volkswagen',
        '/sr/cars/opel',
        '/sr/model/bmw-x5',
        '/sr/model/bmw-serija-5',
        '/sr/model/audi-a4',
        '/sr/model/golf-6',
      ]) {
        assert.ok(homeNav0.includes(`href="${href}"`), `Expected ${href} in /sr quick links`);
        assert.ok(invNav0.includes(`href="${href}"`), `Expected ${href} in /sr/inventory quick links`);
      }
      assert.ok(homeNav0.includes('href="/sr/blog/polovni-automobili-iz-svajcarske"'));

      for (const emptyHref of ['/sr/model/bmw-x3', '/sr/cars/mercedes-benz', '/sr/model/audi-a6', '/sr/cars/skoda']) {
        assert.equal(homeNav0.includes(`href="${emptyHref}"`), false, `Empty ${emptyHref} must be hidden on /sr`);
        assert.equal(invNav0.includes(`href="${emptyHref}"`), false, `Empty ${emptyHref} must be hidden on /sr/inventory`);
      }

      // ── STATE B: 0 -> 1 (add 1 Mercedes-Benz C220 and 1 Audi A6 as AVAILABLE) ──
      memRows = [
        ...memRows,
        makeDbRow({ id: 'v-mb-1', slug: 'mercedes-c220-test', title: 'Mercedes C220', brand: 'Mercedes-Benz', model: 'C220', status: 'AVAILABLE' }),
        makeDbRow({ id: 'v-a6-1', slug: 'audi-a6-test', title: 'Audi A6 3.0 TDI', brand: 'Audi', model: 'A6', status: 'AVAILABLE' }),
      ];

      const [active1, invHtml1] = await Promise.all([
        getActiveCategorySilos(),
        InventoryPage({ params: Promise.resolve({ locale: 'sr' }) }).then((el) => renderToStaticMarkup(el)),
      ]);
      const homeNav1 = renderToStaticMarkup(
        React.createElement(HomepageQuickLinks, { activeCategories: active1 }),
      );
      const invNav1 = extractNavBlock(invHtml1, 'Pregled po markama i modelima');

      assert.ok(homeNav1.includes('href="/sr/cars/mercedes-benz"'), '0 -> 1 Mercedes must appear on /sr');
      assert.ok(invNav1.includes('href="/sr/cars/mercedes-benz"'), '0 -> 1 Mercedes must appear on /sr/inventory');
      assert.ok(homeNav1.includes('href="/sr/model/audi-a6"'), '0 -> 1 Audi A6 must appear on /sr');
      assert.ok(invNav1.includes('href="/sr/model/audi-a6"'), '0 -> 1 Audi A6 must appear on /sr/inventory');

      // ── STATE C: 1 -> 0 (sell Mercedes, hide Audi A6, sell Golf 6 -> all 3 disappear) ──
      memRows = memRows.map((row) => {
        if (row.id === 'v-mb-1') return { ...row, status: 'SOLD' as const };
        if (row.id === 'v-a6-1') return { ...row, status: 'HIDDEN' as const };
        if (row.id === 'v14') return { ...row, status: 'SOLD' as const };
        return row;
      });

      const [active2, invHtml2] = await Promise.all([
        getActiveCategorySilos(),
        InventoryPage({ params: Promise.resolve({ locale: 'sr' }) }).then((el) => renderToStaticMarkup(el)),
      ]);
      const homeNav2 = renderToStaticMarkup(
        React.createElement(HomepageQuickLinks, { activeCategories: active2 }),
      );
      const invNav2 = extractNavBlock(invHtml2, 'Pregled po markama i modelima');

      for (const removedHref of ['/sr/cars/mercedes-benz', '/sr/model/audi-a6', '/sr/model/golf-6']) {
        assert.equal(homeNav2.includes(`href="${removedHref}"`), false, `1 -> 0 removed ${removedHref} on /sr`);
        assert.equal(invNav2.includes(`href="${removedHref}"`), false, `1 -> 0 removed ${removedHref} on /sr/inventory`);
      }

      // ── Verify zero metadata drift on /sr and /sr/inventory ──
      const homeMeta = await generateHomeMetadata({ params: Promise.resolve({ locale: 'sr' }) });
      const invMeta = await generateInventoryMetadata({ params: Promise.resolve({ locale: 'sr' }) });
      assert.equal(homeMeta.alternates?.canonical, '/sr');
      assert.equal(invMeta.alternates?.canonical, '/sr/inventory');
    } finally {
      (prisma.vehicle as unknown as { findMany: typeof originalFindMany }).findMany = originalFindMany;
      if (originalDatabaseUrl === undefined) {
        delete process.env.DATABASE_URL;
      } else {
        process.env.DATABASE_URL = originalDatabaseUrl;
      }
    }
  });

  test('DB query failure preserves registered category quick links on both /sr and /sr/inventory (degraded: true fallback)', async () => {
    const originalFindMany = prisma.vehicle.findMany;
    const originalDatabaseUrl = process.env.DATABASE_URL;
    try {
      process.env.DATABASE_URL = originalDatabaseUrl || 'postgresql://simulated:test@localhost:5432/test';
      (prisma.vehicle as unknown as { findMany: () => Promise<never> }).findMany = async () => {
        throw new Error('P1001: Simulated transient timeout');
      };

      const res = await getActiveCategorySilos();
      assert.equal(res.degraded, true);
      assert.equal(res.brands.length, BRAND_SILOS.length);
      assert.equal(res.models.length, MODEL_SILOS.length);

      const homeFallback = renderToStaticMarkup(
        React.createElement(HomepageQuickLinks, { activeCategories: res }),
      );
      const invFallback = extractNavBlock(
        renderToStaticMarkup(await InventoryPage({ params: Promise.resolve({ locale: 'sr' }) })),
        'Pregled po markama i modelima',
      );
      for (const brand of BRAND_SILOS) {
        assert.ok(homeFallback.includes(`href="/sr/cars/${brand.slug}"`));
        assert.ok(invFallback.includes(`href="/sr/cars/${brand.slug}"`));
      }
      for (const model of MODEL_SILOS) {
        assert.ok(homeFallback.includes(`href="/sr/model/${model.slug}"`));
        assert.ok(invFallback.includes(`href="/sr/model/${model.slug}"`));
      }
    } finally {
      (prisma.vehicle as unknown as { findMany: typeof originalFindMany }).findMany = originalFindMany;
      if (originalDatabaseUrl === undefined) {
        delete process.env.DATABASE_URL;
      } else {
        process.env.DATABASE_URL = originalDatabaseUrl;
      }
    }
  });
});

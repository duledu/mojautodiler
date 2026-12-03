import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  HOMEPAGE_VEHICLE_LIMIT,
  computeHomepageOrderRevision,
  extractHomepageSortOrder,
  isInternalVehicleTag,
  sortAllVehiclesForAdminOrder,
  sortVehiclesForHomepage,
  stripInternalVehicleTags,
  validateHomepageOrderPayload,
  withHomepageSortOrderTag,
  type HomepageSortableVehicle,
} from '@/lib/homepage-order';

function makeVehicle(
  id: string,
  overrides: Partial<HomepageSortableVehicle> = {},
): HomepageSortableVehicle {
  return {
    id,
    status: 'active',
    homepageSortOrder: null,
    showcase: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('UX-001.1 Homepage Vehicle Grid (12) & Admin Ordering', () => {
  test('handles 0, 1, 8, 11, 12, 13, and 15 active vehicles with max 12 limit', () => {
    for (const count of [0, 1, 8, 11, 12, 13, 15]) {
      const vehicles = Array.from({ length: count }, (_, i) =>
        makeVehicle(`v-${i + 1}`, {
          createdAt: new Date(Date.UTC(2026, 0, i + 1)).toISOString(),
        }),
      );
      const result = sortVehiclesForHomepage(vehicles, HOMEPAGE_VEHICLE_LIMIT);
      assert.equal(result.length, Math.min(count, 12), `Expected min(${count}, 12) vehicles`);
    }
  });

  test('prioritizes manual homepageSortOrder, appends newly added vehicles at the end, and deduplicates', () => {
    const vehicles = [
      makeVehicle('v-new-1', { createdAt: '2026-06-10T00:00:00.000Z', homepageSortOrder: null }),
      makeVehicle('v-ord-3', { createdAt: '2026-01-01T00:00:00.000Z', homepageSortOrder: 3 }),
      makeVehicle('v-ord-1', { createdAt: '2026-01-02T00:00:00.000Z', homepageSortOrder: 1 }),
      makeVehicle('v-ord-1', { createdAt: '2026-01-02T00:00:00.000Z', homepageSortOrder: 1 }), // duplicate
      makeVehicle('v-ord-2', { createdAt: '2026-01-03T00:00:00.000Z', homepageSortOrder: 2 }),
      makeVehicle('v-new-2', { createdAt: '2026-06-15T00:00:00.000Z', homepageSortOrder: null }),
    ];

    const result = sortVehiclesForHomepage(vehicles, 12);
    assert.deepEqual(
      result.map((v) => v.id),
      ['v-ord-1', 'v-ord-2', 'v-ord-3', 'v-new-2', 'v-new-1'],
    );
  });

  test('excludes sold/hidden/draft vehicles and automatically fills freed slots with next active vehicles', () => {
    const vehicles = Array.from({ length: 15 }, (_, i) =>
      makeVehicle(`v-${i + 1}`, {
        homepageSortOrder: i + 1,
        status: i === 1 ? 'sold' : i === 4 ? 'hidden' : i === 7 ? 'draft' : 'active',
      }),
    );

    const result = sortVehiclesForHomepage(vehicles, 12);
    assert.equal(result.length, 12);
    assert.deepEqual(
      result.map((v) => v.id),
      ['v-1', 'v-3', 'v-4', 'v-6', 'v-7', 'v-9', 'v-10', 'v-11', 'v-12', 'v-13', 'v-14', 'v-15'],
    );
  });

  test('extracts, sets, and resets hp_order:* tag without disturbing unrelated tags', () => {
    const initial = ['cv:with_vin', 'custom:tag'];
    const withOrder = withHomepageSortOrderTag(initial, 4);
    assert.deepEqual(withOrder, ['cv:with_vin', 'custom:tag', 'hp_order:4']);
    assert.equal(extractHomepageSortOrder(withOrder), 4);

    const updated = withHomepageSortOrderTag(withOrder, 1);
    assert.deepEqual(updated, ['cv:with_vin', 'custom:tag', 'hp_order:1']);
    assert.equal(extractHomepageSortOrder(updated), 1);

    const reset = withHomepageSortOrderTag(updated, null);
    assert.deepEqual(reset, ['cv:with_vin', 'custom:tag']);
    assert.equal(extractHomepageSortOrder(reset), null);
  });

  test('validates order payload strictly and detects concurrent revision changes', () => {
    const existing = ['a', 'b', 'c'];

    assert.equal(validateHomepageOrderPayload('not-array', existing).ok, false);
    assert.equal(validateHomepageOrderPayload([], existing).ok, false);
    assert.equal(validateHomepageOrderPayload(['a', 'a'], existing).ok, false);
    assert.equal(validateHomepageOrderPayload(['a', 'unknown'], existing).ok, false);

    const ok = validateHomepageOrderPayload(['c', 'a', 'b'], existing);
    assert.equal(ok.ok, true);
    if (ok.ok) assert.deepEqual(ok.ids, ['c', 'a', 'b']);

    const vBefore = [makeVehicle('a', { homepageSortOrder: 1 }), makeVehicle('b', { homepageSortOrder: 2 })];
    const vAfter = [makeVehicle('a', { homepageSortOrder: 2 }), makeVehicle('b', { homepageSortOrder: 1 })];
    assert.notEqual(computeHomepageOrderRevision(vBefore), computeHomepageOrderRevision(vAfter));

    const adminSorted = sortAllVehiclesForAdminOrder([
      makeVehicle('b', { homepageSortOrder: 2 }),
      makeVehicle('a', { homepageSortOrder: 1 }),
    ]);
    assert.deepEqual(adminSorted.map((v) => v.id), ['a', 'b']);
  });

  test('homepage requests 12 vehicles, renders centered bottom CTA, and keeps SEO/H1 intact', () => {
    const homeSrc = readFileSync(new URL('../app/[locale]/page.tsx', import.meta.url), 'utf8');
    assert.ok(homeSrc.includes('getShowcaseVehicles(12)'));
    assert.ok(homeSrc.includes('data-testid="homepage-vehicles-bottom-cta"'));
    assert.ok(homeSrc.includes('flex justify-center'));
    // Both top and bottom CTAs use identical copy.viewAll & /inventory link
    const ctaMatches = homeSrc.match(/href=\{`\/\$\{currentLocale\}\/inventory`\}/g) ?? [];
    assert.ok(ctaMatches.length >= 3, 'Expected hero CTA + top CTA + bottom CTA linking to inventory');
  });

  test('admin API route enforces auth, atomic save/reset, conflict handling, and cache revalidation', () => {
    const routeSrc = readFileSync(
      new URL('../app/api/admin/vehicles/homepage-order/route.ts', import.meta.url),
      'utf8',
    );
    assert.ok(routeSrc.includes('verifySessionToken'));
    assert.ok(routeSrc.includes('status: 401'));
    assert.ok(routeSrc.includes('status: 400'));
    assert.ok(routeSrc.includes('status: 409'));
    assert.ok(routeSrc.includes("revalidatePath('/sr')"));
  });

  test('strips internal system tags (hp_order:*, cv:*) from admin TagInput while preserving public tags and server-side order', () => {
    assert.equal(isInternalVehicleTag('hp_order:1'), true);
    assert.equal(isInternalVehicleTag('HP_ORDER:12'), true);
    assert.equal(isInternalVehicleTag('cv:with_vin'), true);
    assert.equal(isInternalVehicleTag('cv:no_vin'), true);
    assert.equal(isInternalVehicleTag('švajcarska'), false);
    assert.equal(isInternalVehicleTag('prvi vlasnik'), false);

    const mixed = ['švajcarska', 'hp_order:3', 'cv:with_vin', 'prvi vlasnik', 'cv:no_vin'];
    assert.deepEqual(stripInternalVehicleTags(mixed), ['švajcarska', 'prvi vlasnik']);

    const formSrc = readFileSync(
      new URL('../components/admin/VehicleFormClient.tsx', import.meta.url),
      'utf8',
    );
    assert.ok(formSrc.includes('stripInternalVehicleTags(vehicle?.tags)'));
    assert.ok(formSrc.includes('tags={stripInternalVehicleTags(form.tags)}'));
    assert.ok(formSrc.includes("onChange={(nextTags) => set('tags')(stripInternalVehicleTags(nextTags))}"));

    const dbVehiclesSrc = readFileSync(
      new URL('../lib/db/vehicles.ts', import.meta.url),
      'utf8',
    );
    assert.ok(dbVehiclesSrc.includes('const existingOrder = extractHomepageSortOrder(existing?.tags);'));
    assert.ok(dbVehiclesSrc.includes('tagsToSet = withHomepageSortOrderTag(baseTags, existingOrder);'));
  });

  test('disables GA4 and Meta Pixel on Vercel Preview deployments to prevent production analytics contamination', () => {
    const gaSrc = readFileSync(
      new URL('../components/analytics/GoogleAnalytics.tsx', import.meta.url),
      'utf8',
    );
    const metaSrc = readFileSync(
      new URL('../lib/meta-pixel.ts', import.meta.url),
      'utf8',
    );
    assert.ok(gaSrc.includes("process.env.NEXT_PUBLIC_VERCEL_ENV === 'preview'"));
    assert.ok(metaSrc.includes("process.env.NEXT_PUBLIC_VERCEL_ENV === 'preview'"));
  });
});

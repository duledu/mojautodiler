import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import VehicleCard from '@/components/vehicle/VehicleCard';
import { getTranslations } from '@/lib/i18n';
import type { Vehicle } from '@/types/vehicle';

const baseVehicle: Vehicle = {
  id: 'veh-ux001-1',
  slug: 'jeep-grand-cherokee-30-crd-summit-4x4-2014',
  title: 'Jeep Grand Cherokee 3.0 CRD Summit 4x4 Limited Edition',
  brand: 'Jeep',
  model: 'Grand Cherokee',
  generation: 'WK2 facelift / Summit',
  year: 2017,
  mileage: 195000,
  price: 16800,
  currency: 'EUR',
  vatMode: 'NONE',
  fuelType: 'dizel',
  transmission: 'automatski',
  drivetrain: '4x4',
  bodyType: 'suv',
  condition: 'uvoz',
  engineSize: 2987,
  horsepower: 250,
  doors: 5,
  seats: 5,
  color: 'Crna',
  origin: 'Švajcarska',
  description: 'Opis vozila',
  equipment: [],
  safetyFeatures: [],
  features: [],
  images: [
    { id: 'img-1', url: '/test_11.jpg', alt: 'Jeep 1', order: 0 },
    { id: 'img-2', url: '/test_11.jpg', alt: 'Jeep 2', order: 1 },
  ],
  status: 'active',
  featured: false,
  showcase: true,
  onSale: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  dealer: {
    id: 'dealer-1',
    name: 'Partner Auto',
    slug: 'partner-auto',
    phone: '+381601234567',
    location: 'Preševo',
    isVerified: true,
    status: 'active',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
};

describe('UX-001 Mobile Vehicle Grid Optimization', () => {
  test('homepage Polovni automobili section renders 2-column mobile grid with 10-12px gap and md+ desktop grid intact', () => {
    const homeSrc = readFileSync(new URL('../app/[locale]/page.tsx', import.meta.url), 'utf8');

    assert.ok(homeSrc.includes('data-testid="homepage-vehicles-grid"'));
    assert.ok(
      homeSrc.includes('grid grid-cols-2 gap-2.5 min-[390px]:gap-3 md:grid-cols-2 md:gap-5 xl:grid-cols-4'),
      'Homepage grid must use 2 columns with 10-12px gap below 768px and preserve md+ layout',
    );
    assert.ok(
      homeSrc.includes('<VehicleCard vehicle={vehicle} locale={currentLocale} t={t} mobileCompact />'),
      'Homepage grid must enable mobileCompact on VehicleCard',
    );
    assert.ok(
      homeSrc.includes('asH1'),
      'Homepage Polovni automobili section must keep its H1 heading',
    );
  });

  test('other pages using VehicleCard remain untouched (mobileCompact not enabled)', () => {
    const inventorySrc = readFileSync(
      new URL('../components/vehicle/InventoryClient.tsx', import.meta.url),
      'utf8',
    );
    const detailSrc = readFileSync(
      new URL('../components/vehicle/VehicleDetailClient.tsx', import.meta.url),
      'utf8',
    );
    const blogAdminSrc = readFileSync(
      new URL('../components/admin/BlogFormClient.tsx', import.meta.url),
      'utf8',
    );

    assert.equal(inventorySrc.includes('mobileCompact'), false);
    assert.equal(detailSrc.includes('mobileCompact'), false);
    assert.equal(blogAdminSrc.includes('mobileCompact'), false);
  });

  test('VehicleCard with mobileCompact renders single semantic link, 4:3 mobile photo, full SEO title, gold price, 2-line specs, and hides large badges below 768px', () => {
    const t = getTranslations('sr');
    const html = renderToStaticMarkup(
      React.createElement(VehicleCard, {
        vehicle: baseVehicle,
        locale: 'sr',
        t,
        mobileCompact: true,
      }),
    );

    // Single outer link, no nested links
    const anchorMatches = html.match(/<a\b/g) ?? [];
    assert.equal(anchorMatches.length, 1, 'Card must contain exactly one semantic anchor link');
    assert.ok(html.includes(`href="/sr/vehicle/${baseVehicle.slug}"`));

    // Full vehicle title preserved in HTML h3 (not truncated in DOM)
    assert.ok(html.includes(baseVehicle.title));
    assert.ok(html.includes('line-clamp-2'));

    // 4:3 photo on mobile, 16:10 on md+
    assert.ok(html.includes('aspect-[4/3] md:aspect-[16/10]'));

    // Compact 2-line specs formatted dynamically without hardcoded values
    assert.ok(html.includes('data-testid="vehicle-card-compact-specs"'));
    assert.ok(html.includes('2017. · 195.000 km'));
    assert.ok(html.includes('Dizel · Automatski'));

    // Desktop specs & large badges hidden below 768px (md:)
    assert.ok(html.includes('hidden md:grid'));
    assert.ok(html.includes('mt-4 hidden md:flex'));
    assert.ok(html.includes('mt-4 mb-5 hidden md:flex'));
    assert.ok(html.includes('hidden pt-4 md:flex'));

    // Photo counter preserved
    assert.ok(html.includes('>2<'));
  });

  test('VehicleCard with mobileCompact handles missing optional fields and single image cleanly', () => {
    const t = getTranslations('sr');
    const minimalVehicle: Vehicle = {
      ...baseVehicle,
      id: 'veh-ux001-2',
      generation: undefined,
      dealer: undefined,
      images: [baseVehicle.images[0]],
    };

    const html = renderToStaticMarkup(
      React.createElement(VehicleCard, {
        vehicle: minimalVehicle,
        locale: 'sr',
        t,
        mobileCompact: true,
      }),
    );

    assert.ok(html.includes(minimalVehicle.title));
    assert.ok(html.includes('2017. · 195.000 km'));
    assert.ok(html.includes('Dizel · Automatski'));
    // Single image should not render photo count badge
    assert.equal(html.includes('bg-black/55'), false);
  });

  test('VehicleCard without mobileCompact preserves default layout untouched', () => {
    const t = getTranslations('sr');
    const html = renderToStaticMarkup(
      React.createElement(VehicleCard, {
        vehicle: baseVehicle,
        locale: 'sr',
        t,
      }),
    );

    assert.equal(html.includes('data-testid="vehicle-card-compact-specs"'), false);
    assert.equal(html.includes('data-mobile-compact="true"'), false);
    assert.ok(html.includes('aspect-[16/9] sm:aspect-[16/10]'));
  });
});

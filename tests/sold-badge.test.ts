import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { SOLD_BADGE_TAG, hasSoldBadgeTag, withSoldBadgeTag } from '@/lib/vehicle-badges';
import { isInternalVehicleTag, stripInternalVehicleTags } from '@/lib/homepage-order';
import {
  computeHomepageOrderRevision,
  sortVehiclesForHomepage,
} from '@/lib/homepage-order';
import { toAppVehicle } from '@/lib/db/mappers';
import { isPubliclyVisibleVehicle } from '@/lib/db/vehicles';
import { buildVehicleJsonLd } from '@/lib/seo/structured-data';
import { getTranslations } from '@/lib/i18n';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import VehicleCard from '@/components/vehicle/VehicleCard';
import HeroVehicleCard from '@/components/vehicle/HeroVehicleCard';
import VehicleDetailClient from '@/components/vehicle/VehicleDetailClient';
import VehicleFormClient from '@/components/admin/VehicleFormClient';
import AdminVehiclesClient from '@/components/admin/AdminVehiclesClient';
import { emptyDealerInfo } from '@/lib/db/mappers';
import type { Vehicle } from '@/types/vehicle';
import type { Prisma } from '@prisma/client';

type PrismaVehicleRow = Prisma.VehicleGetPayload<{ include: { dealer: true; media: true } }>;

function makeVehicle(overrides: Partial<Vehicle> = {}): Vehicle {
  return {
    id: 'veh-sold-badge-1',
    slug: 'bmw-520d-g30-2018-test',
    title: 'BMW 520d G30 Luxury Line',
    brand: 'BMW',
    model: '520d',
    generation: 'G30',
    year: 2018,
    mileage: 142000,
    price: 23900,
    currency: 'EUR',
    vatMode: 'NONE',
    fuelType: 'dizel',
    transmission: 'automatski',
    drivetrain: 'zadnji',
    bodyType: 'limuzina',
    condition: 'uvoz',
    engineSize: 1995,
    horsepower: 190,
    kilowatts: 140,
    doors: 4,
    seats: 5,
    color: 'Crna metalik',
    description: 'Detaljan opis vozila koje ostaje dostupno na sajtu.',
    equipment: ['Navigacija', 'LED svetla'],
    safetyFeatures: ['ABS', 'ESP'],
    features: ['Servisna knjiga'],
    images: [
      { id: 'img-1', url: '/test_11.jpg', alt: 'BMW 1', order: 1 },
      { id: 'img-2', url: '/test_11.jpg', alt: 'BMW 2', order: 2 },
    ],
    status: 'active',
    featured: false,
    showcase: true,
    onSale: false,
    soldBadge: false,
    homepageSortOrder: 2,
    tags: ['hp_order:2', 'cv:no_vin'],
    carVerticalVinMode: 'NO_VIN',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    dealer: {
      id: 'dealer-1',
      name: 'Partner Auto',
      slug: 'partner-auto',
      phone: '+381601234567',
      viber: '+381601234567',
      location: 'Preševo',
      isVerified: true,
      status: 'active',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    ...overrides,
  };
}

function makePrismaRow(tags: string[]): PrismaVehicleRow {
  const now = new Date('2026-01-01T00:00:00.000Z');
  return {
    id: 'veh-db-1',
    slug: 'bmw-520d-g30-2018-test',
    title: 'BMW 520d G30 Luxury Line',
    brand: 'BMW',
    model: '520d',
    generation: 'G30',
    year: 2018,
    mileage: 142000,
    price: 23900,
    currency: 'EUR',
    vatMode: 'NONE',
    fuelType: 'dizel',
    transmission: 'automatski',
    drivetrain: 'zadnji',
    bodyType: 'limuzina',
    condition: 'uvoz',
    engineSize: 1995,
    horsepower: 190,
    kilowatts: 140,
    doors: 4,
    seats: 5,
    color: 'Crna metalik',
    interiorColor: null,
    vin: null,
    registration: null,
    origin: 'Švajcarska',
    description: 'Detaljan opis vozila.',
    dealerNotes: null,
    equipment: ['Navigacija'],
    safetyFeatures: ['ABS'],
    features: ['Servisna knjiga'],
    images: ['/test_11.jpg'],
    tags,
    videoUrl: null,
    status: 'AVAILABLE',
    featured: false,
    showcase: true,
    onSale: true,
    dealerId: null,
    dealer: null,
    media: [],
    contactPhone: null,
    contactViber: null,
    contactName: null,
    createdAt: now,
    updatedAt: now,
  };
}

describe('Manual visual-only "PRODATO" badge (soldBadge)', () => {
  test('tag helpers toggle badge:sold cleanly without disturbing hp_order:*, cv:*, or user tags', () => {
    const initialTags = ['švajcarska', 'hp_order:2', 'cv:with_vin', 'prvi vlasnik'];

    assert.equal(hasSoldBadgeTag(initialTags), false);
    assert.equal(isInternalVehicleTag(SOLD_BADGE_TAG), true);
    assert.equal(isInternalVehicleTag('BADGE:SOLD'), true);

    const enabled = withSoldBadgeTag(initialTags, true);
    assert.equal(hasSoldBadgeTag(enabled), true);
    assert.deepEqual(enabled, ['švajcarska', 'hp_order:2', 'cv:with_vin', 'prvi vlasnik', 'badge:sold']);

    // Internal badge:sold tag is hidden from admin TagInput UI
    assert.deepEqual(stripInternalVehicleTags(enabled), ['švajcarska', 'prvi vlasnik']);

    // Idempotent ON -> ON does not duplicate badge:sold
    assert.deepEqual(withSoldBadgeTag(enabled, true), enabled);

    // Turning OFF removes badge:sold while keeping all other tags intact
    const disabled = withSoldBadgeTag(enabled, false);
    assert.equal(hasSoldBadgeTag(disabled), false);
    assert.deepEqual(disabled, initialTags);
  });

  test('toAppVehicle maps badge:sold to soldBadge without altering status, order, price, slug, or description', () => {
    const rowWithBadge = makePrismaRow(['hp_order:2', 'cv:no_vin', 'badge:sold', 'premium']);
    const mappedWithBadge = toAppVehicle(rowWithBadge);

    assert.equal(mappedWithBadge.soldBadge, true);
    assert.equal(mappedWithBadge.status, 'active');
    assert.equal(mappedWithBadge.onSale, true);
    assert.equal(mappedWithBadge.homepageSortOrder, 2);
    assert.equal(mappedWithBadge.slug, 'bmw-520d-g30-2018-test');
    assert.equal(mappedWithBadge.price, 23900);
    assert.equal(mappedWithBadge.description, 'Detaljan opis vozila.');

    const rowWithoutBadge = makePrismaRow(['hp_order:2', 'cv:no_vin', 'premium']);
    const mappedWithoutBadge = toAppVehicle(rowWithoutBadge);
    assert.equal(mappedWithoutBadge.soldBadge, false);
    assert.equal(mappedWithoutBadge.status, 'active');
  });

  test('toggling soldBadge keeps public visibility, homepage position, revision token, and InStock JSON-LD unchanged', () => {
    const base = makeVehicle({ id: 'v2', homepageSortOrder: 2, soldBadge: false });
    const withBadge = makeVehicle({ id: 'v2', homepageSortOrder: 2, soldBadge: true });
    const other1 = makeVehicle({ id: 'v1', slug: 'v1', homepageSortOrder: 1 });
    const other3 = makeVehicle({ id: 'v3', slug: 'v3', homepageSortOrder: 3 });

    assert.equal(isPubliclyVisibleVehicle(withBadge), true);
    assert.deepEqual(
      sortVehiclesForHomepage([other3, withBadge, other1], 12).map((v) => v.id),
      ['v1', 'v2', 'v3'],
    );
    assert.equal(
      computeHomepageOrderRevision([other1, base, other3]),
      computeHomepageOrderRevision([other1, withBadge, other3]),
    );

    const ldOff = buildVehicleJsonLd(base, 'https://www.mojautodiler.com', 'sr');
    const ldOn = buildVehicleJsonLd(withBadge, 'https://www.mojautodiler.com', 'sr');
    assert.equal((ldOn.offers as { availability: string }).availability, 'https://schema.org/InStock');
    assert.deepEqual(ldOn, ldOff);
  });

  test('VehicleCard renders PRODATO badge on mobileCompact and desktop without dimming active listings or altering URL/price', () => {
    const t = getTranslations('sr');

    for (const mobileCompact of [true, false]) {
      const htmlOn = renderToStaticMarkup(
        React.createElement(VehicleCard, {
          vehicle: makeVehicle({ soldBadge: true }),
          locale: 'sr',
          t,
          mobileCompact,
        }),
      );

      assert.ok(htmlOn.includes('data-testid="vehicle-sold-badge"'), `mobileCompact=${mobileCompact} shows badge`);
      assert.ok(htmlOn.includes('PRODATO'));
      assert.equal(htmlOn.includes('opacity-70'), false, 'visual badge must NOT dim active card like archived sold');
      assert.ok(htmlOn.includes('href="/sr/vehicle/bmw-520d-g30-2018-test"'));
      assert.ok(htmlOn.includes('23.900'));

      // Coexists cleanly with AKCIJA
      const htmlBoth = renderToStaticMarkup(
        React.createElement(VehicleCard, {
          vehicle: makeVehicle({ soldBadge: true, onSale: true }),
          locale: 'sr',
          t,
          mobileCompact,
        }),
      );
      assert.ok(htmlBoth.includes('PRODATO'));
      assert.ok(htmlBoth.includes('badge-akcija'));

      // Removing soldBadge cleanly hides it
      const htmlOff = renderToStaticMarkup(
        React.createElement(VehicleCard, {
          vehicle: makeVehicle({ soldBadge: false }),
          locale: 'sr',
          t,
          mobileCompact,
        }),
      );
      assert.equal(htmlOff.includes('data-testid="vehicle-sold-badge"'), false);

      // Existing archived sold status (status: 'sold') preserves old VehicleStatusBadge + opacity-70
      const htmlArchivedSold = renderToStaticMarkup(
        React.createElement(VehicleCard, {
          vehicle: makeVehicle({ status: 'sold', soldBadge: true }),
          locale: 'sr',
          t,
          mobileCompact,
        }),
      );
      assert.ok(htmlArchivedSold.includes('opacity-70'));
      assert.ok(htmlArchivedSold.includes('>Prodato<'));
      assert.equal(htmlArchivedSold.includes('data-testid="vehicle-sold-badge"'), false);
    }
  });

  test('HeroVehicleCard renders PRODATO badge alongside featured and AKCIJA and preserves Novo u ponudi', () => {
    const t = getTranslations('sr');
    const recentIso = new Date().toISOString();

    const htmlHeroBadge = renderToStaticMarkup(
      React.createElement(HeroVehicleCard, {
        vehicle: makeVehicle({ featured: true, onSale: true, soldBadge: true, createdAt: recentIso }),
        locale: 'sr',
        t,
        featuredLabel: 'IZDVOJENA PONUDA',
        verifiedLine: 'Proverena ponuda',
        viewLabel: 'Pogledaj',
      }),
    );
    assert.ok(htmlHeroBadge.includes('data-testid="vehicle-sold-badge"'));
    assert.ok(htmlHeroBadge.includes('PRODATO'));
    assert.ok(htmlHeroBadge.includes('badge-akcija'));
    assert.ok(htmlHeroBadge.includes('Novo u ponudi'));

    // Older active vehicle with soldBadge suppresses contradictory "Dostupno" pill
    const htmlHeroOlder = renderToStaticMarkup(
      React.createElement(HeroVehicleCard, {
        vehicle: makeVehicle({ featured: true, soldBadge: true }),
        locale: 'sr',
        t,
        featuredLabel: 'IZDVOJENA PONUDA',
        verifiedLine: 'Proverena ponuda',
        viewLabel: 'Pogledaj',
      }),
    );
    assert.ok(htmlHeroOlder.includes('PRODATO'));
    assert.equal(htmlHeroOlder.includes('Dostupno'), false);

    // Without soldBadge, Dostupno still renders as before
    const htmlHeroDefault = renderToStaticMarkup(
      React.createElement(HeroVehicleCard, {
        vehicle: makeVehicle({ featured: true, soldBadge: false }),
        locale: 'sr',
        t,
        featuredLabel: 'IZDVOJENA PONUDA',
        verifiedLine: 'Proverena ponuda',
        viewLabel: 'Pogledaj',
      }),
    );
    assert.equal(htmlHeroDefault.includes('data-testid="vehicle-sold-badge"'), false);
    assert.ok(htmlHeroDefault.includes('Dostupno'));
  });

  test('VehicleDetailClient displays PRODATO badge visibly on mobile and desktop while keeping listing data intact', () => {
    const t = getTranslations('sr');
    const dealer = {
      ...emptyDealerInfo(),
      name: 'Moj Auto Diler',
      phone: '+381601234567',
      viber: '+381601234567',
    };

    const htmlOn = renderToStaticMarkup(
      React.createElement(VehicleDetailClient, {
        vehicle: makeVehicle({ soldBadge: true }),
        similar: [],
        locale: 'sr',
        t,
        dealer,
      }),
    );
    assert.ok(htmlOn.includes('data-testid="vehicle-sold-badge"'));
    assert.ok(htmlOn.includes('PRODATO'));
    // Must not repeat contradictory "Dostupno" status badge alongside PRODATO
    assert.equal(htmlOn.includes('>Dostupno<'), false);
    // All existing vehicle detail content & CTAs stay intact
    assert.ok(htmlOn.includes('BMW 520d G30 Luxury Line'));
    assert.ok(htmlOn.includes('Detaljan opis vozila koje ostaje dostupno na sajtu.'));
    assert.ok(htmlOn.includes('23.900'));

    // Recent vehicle preserves "Novo u ponudi" badge even when soldBadge is not interfering, and badge removes cleanly when OFF
    const htmlOff = renderToStaticMarkup(
      React.createElement(VehicleDetailClient, {
        vehicle: makeVehicle({ soldBadge: false }),
        similar: [],
        locale: 'sr',
        t,
        dealer,
      }),
    );
    assert.equal(htmlOff.includes('data-testid="vehicle-sold-badge"'), false);
    assert.ok(htmlOff.includes('>Dostupno<'));

    // Guard invariant: VehicleDetailClient must not reference mobileCompact
    const detailSrc = readFileSync(
      new URL('../components/vehicle/VehicleDetailClient.tsx', import.meta.url),
      'utf8',
    );
    assert.equal(detailSrc.includes('mobileCompact'), false);
  });

  test('Admin VehicleFormClient and AdminVehiclesClient expose PRODATO badge controls alongside AKCIJA and archive status', () => {
    const formHtmlOn = renderToStaticMarkup(
      React.createElement(
        PathnameContext.Provider,
        { value: '/sr/admin/vehicles/veh-sold-badge-1/edit' },
        React.createElement(VehicleFormClient, {
          mode: 'edit',
          vehicle: makeVehicle({ soldBadge: true, onSale: true }),
        }),
      ),
    );
    assert.ok(formHtmlOn.includes('data-testid="toggle-sold-badge"'));
    assert.ok(formHtmlOn.includes('PRODATO: vizuelna značka'));
    assert.ok(formHtmlOn.includes('AKCIJA — posebna ponuda'));
    assert.ok(formHtmlOn.includes('aria-checked="true"'));

    const formHtmlOff = renderToStaticMarkup(
      React.createElement(
        PathnameContext.Provider,
        { value: '/sr/admin/vehicles/veh-sold-badge-1/edit' },
        React.createElement(VehicleFormClient, {
          mode: 'edit',
          vehicle: makeVehicle({ soldBadge: false }),
        }),
      ),
    );
    assert.ok(formHtmlOff.includes('data-testid="toggle-sold-badge"'));
    assert.ok(formHtmlOff.includes('aria-checked="false"'));

    const listHtml = renderToStaticMarkup(
      React.createElement(
        PathnameContext.Provider,
        { value: '/sr/admin/vehicles' },
        React.createElement(AdminVehiclesClient, {
          vehicles: [makeVehicle({ soldBadge: true, status: 'active' })],
        }),
      ),
    );
    assert.ok(listHtml.includes('data-testid="admin-vehicle-sold-badge-pill"'));
    assert.ok(listHtml.includes('Značka: Prodato'));
    // Underlying status remains Aktivan
    assert.ok(listHtml.includes('Aktivan'));
  });

  test('admin API routes and DB layer wire soldBadge via badge:sold tag without mutating status or hp_order:*', () => {
    const postRoute = readFileSync(
      new URL('../app/api/admin/vehicles/route.ts', import.meta.url),
      'utf8',
    );
    const putRoute = readFileSync(
      new URL('../app/api/admin/vehicles/[id]/route.ts', import.meta.url),
      'utf8',
    );
    const dbVehicles = readFileSync(
      new URL('../lib/db/vehicles.ts', import.meta.url),
      'utf8',
    );

    assert.ok(postRoute.includes('soldBadge:      Boolean(body.soldBadge)'));
    assert.ok(putRoute.includes('soldBadge: Boolean(body.soldBadge)'));
    assert.ok(putRoute.includes("revalidatePath('/sr')"));
    assert.ok(dbVehicles.includes('withSoldBadgeTag'));
    assert.ok(dbVehicles.includes('hasSoldBadgeTag'));
    assert.ok(dbVehicles.includes('tagsToSet = withHomepageSortOrderTag(baseTags, existingOrder);'));
  });
});

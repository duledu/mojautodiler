import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  PREVIOUS_PRICE_TAG_PREFIX,
  extractPreviousPrice,
  hasPriceChange,
  normalizePreviousPrice,
  withPreviousPriceTag,
} from '@/lib/vehicle-pricing';
import { isInternalVehicleTag, stripInternalVehicleTags } from '@/lib/homepage-order';
import { toAppVehicle, emptyDealerInfo } from '@/lib/db/mappers';
import { getTranslations } from '@/lib/i18n';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import VehicleCard from '@/components/vehicle/VehicleCard';
import HeroVehicleCard from '@/components/vehicle/HeroVehicleCard';
import VehicleDetailClient from '@/components/vehicle/VehicleDetailClient';
import VehicleFormClient from '@/components/admin/VehicleFormClient';
import AdminVehiclesClient from '@/components/admin/AdminVehiclesClient';
import type { Vehicle } from '@/types/vehicle';
import type { Prisma } from '@prisma/client';

type PrismaVehicleRow = Prisma.VehicleGetPayload<{ include: { dealer: true; media: true } }>;

function makeVehicle(overrides: Partial<Vehicle> = {}): Vehicle {
  return {
    id: 'veh-price-change-1',
    slug: 'audi-a5-2009-kupe-test',
    title: 'Audi A5',
    brand: 'Audi',
    model: 'A5',
    generation: '8T',
    year: 2009,
    mileage: 245000,
    price: 7500,
    previousPrice: 7900,
    currency: 'EUR',
    vatMode: 'NONE',
    fuelType: 'dizel',
    transmission: 'automatski',
    drivetrain: 'prednji',
    bodyType: 'kupe',
    condition: 'uvoz',
    engineSize: 2698,
    horsepower: 190,
    kilowatts: 140,
    doors: 2,
    seats: 4,
    color: 'Crna metalik',
    description: 'Odlično očuvan Audi A5 sa automatskim menjačem.',
    equipment: ['Navigacija', 'LED svetla'],
    safetyFeatures: ['ABS', 'ESP'],
    features: ['Servisna knjiga'],
    images: [
      { id: 'img-1', url: '/test_11.jpg', alt: 'Audi A5', order: 1 },
    ],
    status: 'active',
    featured: false,
    showcase: true,
    onSale: false,
    soldBadge: false,
    homepageSortOrder: 1,
    tags: ['hp_order:1', 'cv:no_vin', 'price_old:7900'],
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
    id: 'veh-db-price-1',
    slug: 'audi-a5-2009-kupe-test',
    title: 'Audi A5',
    brand: 'Audi',
    model: 'A5',
    generation: '8T',
    year: 2009,
    mileage: 245000,
    price: 7500,
    currency: 'EUR',
    vatMode: 'NONE',
    fuelType: 'dizel',
    transmission: 'automatski',
    drivetrain: 'prednji',
    bodyType: 'kupe',
    condition: 'uvoz',
    engineSize: 2698,
    horsepower: 190,
    kilowatts: 140,
    doors: 2,
    seats: 4,
    color: 'Crna metalik',
    interiorColor: null,
    vin: null,
    registration: null,
    origin: 'Švajcarska',
    description: 'Odlično očuvan Audi A5.',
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
    onSale: false,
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

describe('Vehicle price change ("Promeni cenu" — crossed-out old price + red new price)', () => {
  test('tag helpers store, update, and clear price_old:* cleanly without disturbing other tags', () => {
    const initialTags = ['švajcarska', 'hp_order:1', 'cv:with_vin', 'badge:sold'];

    assert.equal(extractPreviousPrice(initialTags), null);
    assert.equal(isInternalVehicleTag(`${PREVIOUS_PRICE_TAG_PREFIX}7900`), true);
    assert.equal(isInternalVehicleTag('PRICE_OLD:7900'), true);

    const withOld = withPreviousPriceTag(initialTags, 7900);
    assert.equal(extractPreviousPrice(withOld), 7900);
    assert.deepEqual(withOld, ['švajcarska', 'hp_order:1', 'cv:with_vin', 'badge:sold', 'price_old:7900']);
    assert.deepEqual(stripInternalVehicleTags(withOld), ['švajcarska']);

    // Updating replaces previous price_old:* tag without duplicating
    const updated = withPreviousPriceTag(withOld, 8200);
    assert.equal(extractPreviousPrice(updated), 8200);
    assert.deepEqual(updated, ['švajcarska', 'hp_order:1', 'cv:with_vin', 'badge:sold', 'price_old:8200']);

    // Clearing removes price_old:* tag while preserving all other tags
    const cleared = withPreviousPriceTag(updated, null);
    assert.equal(extractPreviousPrice(cleared), null);
    assert.deepEqual(cleared, initialTags);

    // Invalid values normalize to null
    assert.equal(normalizePreviousPrice(0), null);
    assert.equal(normalizePreviousPrice(-500), null);
    assert.equal(normalizePreviousPrice(''), null);
    assert.equal(normalizePreviousPrice(undefined), null);

    // hasPriceChange checks valid previousPrice !== price
    assert.equal(hasPriceChange({ price: 7500, previousPrice: 7900 }), true);
    assert.equal(hasPriceChange({ price: 7500, previousPrice: 7500 }), false);
    assert.equal(hasPriceChange({ price: 7500, previousPrice: null }), false);
  });

  test('toAppVehicle maps price_old:* tag to previousPrice', () => {
    const mapped = toAppVehicle(makePrismaRow(['hp_order:1', 'cv:no_vin', 'price_old:7900']));
    assert.equal(mapped.price, 7500);
    assert.equal(mapped.previousPrice, 7900);

    const mappedNormal = toAppVehicle(makePrismaRow(['hp_order:1', 'cv:no_vin']));
    assert.equal(mappedNormal.price, 7500);
    assert.equal(mappedNormal.previousPrice, null);
  });

  test('VehicleCard renders crossed-out old price and red new price when previousPrice is set', () => {
    const t = getTranslations('sr');

    for (const mobileCompact of [true, false]) {
      const htmlReduced = renderToStaticMarkup(
        React.createElement(VehicleCard, {
          vehicle: makeVehicle({ price: 7500, previousPrice: 7900 }),
          locale: 'sr',
          t,
          mobileCompact,
        }),
      );
      assert.ok(htmlReduced.includes('data-testid="vehicle-previous-price"'));
      assert.ok(htmlReduced.includes('data-testid="vehicle-new-price"'));
      assert.ok(htmlReduced.includes('line-through'));
      assert.ok(htmlReduced.includes('text-red-600'));
      assert.ok(htmlReduced.includes('7.900'));
      assert.ok(htmlReduced.includes('7.500'));

      const htmlRegular = renderToStaticMarkup(
        React.createElement(VehicleCard, {
          vehicle: makeVehicle({ price: 7500, previousPrice: null }),
          locale: 'sr',
          t,
          mobileCompact,
        }),
      );
      assert.equal(htmlRegular.includes('data-testid="vehicle-previous-price"'), false);
      assert.equal(htmlRegular.includes('data-testid="vehicle-new-price"'), false);
      assert.ok(htmlRegular.includes('7.500'));
    }
  });

  test('HeroVehicleCard and VehicleDetailClient render crossed-out old price and red new price', () => {
    const t = getTranslations('sr');

    const heroHtml = renderToStaticMarkup(
      React.createElement(HeroVehicleCard, {
        vehicle: makeVehicle({ featured: true, price: 7500, previousPrice: 7900 }),
        locale: 'sr',
        t,
        featuredLabel: 'IZDVOJENA PONUDA',
        verifiedLine: 'Proverena ponuda',
        viewLabel: 'Pogledaj',
      }),
    );
    assert.ok(heroHtml.includes('data-testid="vehicle-previous-price"'));
    assert.ok(heroHtml.includes('data-testid="vehicle-new-price"'));
    assert.ok(heroHtml.includes('line-through'));
    assert.ok(heroHtml.includes('text-red-600'));
    assert.ok(heroHtml.includes('7.900'));
    assert.ok(heroHtml.includes('7.500'));

    const detailHtml = renderToStaticMarkup(
      React.createElement(VehicleDetailClient, {
        vehicle: makeVehicle({ price: 7500, previousPrice: 7900 }),
        similar: [],
        locale: 'sr',
        t,
        dealer: {
          ...emptyDealerInfo(),
          name: 'Moj Auto Diler',
          phone: '+381601234567',
          viber: '+381601234567',
        },
      }),
    );
    assert.ok(detailHtml.includes('data-testid="vehicle-previous-price"'));
    assert.ok(detailHtml.includes('data-testid="vehicle-new-price"'));
    assert.ok(detailHtml.includes('line-through'));
    assert.ok(detailHtml.includes('text-red-600'));
    assert.ok(detailHtml.includes('7.900'));
    assert.ok(detailHtml.includes('7.500'));
  });

  test('Admin VehicleFormClient and AdminVehiclesClient expose Promeni cenu next to PRODATO badge', () => {
    const formHtml = renderToStaticMarkup(
      React.createElement(
        PathnameContext.Provider,
        { value: '/sr/admin/vehicles/veh-price-change-1/edit' },
        React.createElement(VehicleFormClient, {
          mode: 'edit',
          vehicle: makeVehicle({ price: 7500, previousPrice: 7900, soldBadge: true }),
        }),
      ),
    );
    assert.ok(formHtml.includes('data-testid="toggle-sold-badge"'));
    assert.ok(formHtml.includes('data-testid="toggle-price-change"'));
    assert.ok(formHtml.includes('Promeni cenu'));
    assert.ok(formHtml.includes('data-testid="input-previous-price"'));
    assert.ok(formHtml.includes('data-testid="input-new-price"'));
    assert.ok(formHtml.includes('data-testid="price-change-preview"'));
    assert.ok(formHtml.includes('7.900'));
    assert.ok(formHtml.includes('7.500'));

    const listHtml = renderToStaticMarkup(
      React.createElement(
        PathnameContext.Provider,
        { value: '/sr/admin/vehicles' },
        React.createElement(AdminVehiclesClient, {
          vehicles: [makeVehicle({ price: 7500, previousPrice: 7900 })],
        }),
      ),
    );
    assert.ok(listHtml.includes('data-testid="admin-vehicle-reduced-price"'));
    assert.ok(listHtml.includes('Promeni cenu'));
    assert.ok(listHtml.includes('7.900'));
    assert.ok(listHtml.includes('7.500'));
  });

  test('admin API routes and DB layer persist previousPrice via price_old:* tag', () => {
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

    assert.ok(postRoute.includes('previousPrice:  normalizePreviousPrice(body.previousPrice)'));
    assert.ok(putRoute.includes('previousPrice: normalizePreviousPrice(body.previousPrice)'));
    assert.ok(dbVehicles.includes('withPreviousPriceTag'));
    assert.ok(dbVehicles.includes('extractPreviousPrice'));
  });
});

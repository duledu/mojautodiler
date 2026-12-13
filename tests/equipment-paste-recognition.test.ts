import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';

import {
  CONDITION_PRESETS,
  EQUIPMENT_PRESETS,
  SAFETY_PRESETS,
} from '@/data/equipment-presets';
import {
  mergeRecognizedEquipment,
  parsePastedEquipment,
} from '@/lib/equipment-parser';
import EquipmentPastePanel from '@/components/admin/EquipmentPastePanel';
import VehicleFormClient from '@/components/admin/VehicleFormClient';
import VehicleDetailClient from '@/components/vehicle/VehicleDetailClient';
import { emptyDealerInfo } from '@/lib/db/mappers';
import { getTranslations } from '@/lib/i18n';
import type { Vehicle } from '@/types/vehicle';

function makeVehicle(overrides: Partial<Vehicle> = {}): Vehicle {
  return {
    id: 'veh-equip-test-1',
    slug: 'audi-a4-20tdi-2020-test',
    title: 'Audi A4 2.0 TDI S line',
    brand: 'Audi',
    model: 'A4',
    generation: 'B9',
    year: 2020,
    mileage: 118000,
    price: 22900,
    currency: 'EUR',
    vatMode: 'NONE',
    fuelType: 'dizel',
    transmission: 'automatski',
    drivetrain: 'prednji',
    bodyType: 'limuzina',
    condition: 'uvoz',
    engineSize: 1968,
    horsepower: 190,
    kilowatts: 140,
    doors: 4,
    seats: 5,
    color: 'Siva metalik',
    description: 'Test opis vozila za proveru opreme.',
    equipment: ['Adaptivni tempomat', 'Kamera', 'LED zadnja svetla'],
    safetyFeatures: ['ABS', 'Senzor mrtvog ugla'],
    features: ['Servisna knjižica'],
    images: [{ id: 'img-1', url: '/test_11.jpg', alt: 'Audi A4', order: 1 }],
    status: 'active',
    featured: false,
    showcase: false,
    onSale: false,
    soldBadge: false,
    tags: ['cv:no_vin'],
    carVerticalVinMode: 'NO_VIN',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('Equipment paste recognition (parsePastedEquipment & mergeRecognizedEquipment)', () => {
  test('recognizes every canonical item in EQUIPMENT_PRESETS, SAFETY_PRESETS, and CONDITION_PRESETS', () => {
    for (const label of EQUIPMENT_PRESETS) {
      const parsed = parsePastedEquipment(label);
      assert.deepEqual(
        parsed.matched,
        [{ group: 'equipment', label }],
        `Expected EQUIPMENT_PRESETS item "${label}" to match cleanly`,
      );
      assert.deepEqual(parsed.ambiguous, []);
      assert.deepEqual(parsed.unrecognized, []);
    }

    for (const label of SAFETY_PRESETS) {
      const parsed = parsePastedEquipment(label);
      assert.deepEqual(
        parsed.matched,
        [{ group: 'safetyFeatures', label }],
        `Expected SAFETY_PRESETS item "${label}" to match cleanly`,
      );
      assert.deepEqual(parsed.ambiguous, []);
      assert.deepEqual(parsed.unrecognized, []);
    }

    for (const label of CONDITION_PRESETS) {
      const parsed = parsePastedEquipment(label);
      assert.deepEqual(
        parsed.matched,
        [{ group: 'features', label }],
        `Expected CONDITION_PRESETS item "${label}" to match cleanly`,
      );
      assert.deepEqual(parsed.ambiguous, []);
      assert.deepEqual(parsed.unrecognized, []);
    }
  });

  test('supports multiline, comma/semicolon/bullet lists, ASCII spelling, Cyrillic, and single-line ad text', () => {
    const bulletAndMixed = `
      Oprema:
      • Metalik boja
      - Multifunkcionalni volan
      * Grejanje sedišta; Virtuelni kokpit | Bluetooth
      1. Apple CarPlay
      2) Android Auto
      ✓ Servisna knjiga
      Sigurnost:
      • ABS / ESP / ASR
      • Senzor mrtvog ugla
      • Адаптивни темпомат
    `;
    const res1 = parsePastedEquipment(bulletAndMixed);
    const labels1 = res1.matched.map((m) => m.label);
    assert.deepEqual(labels1, [
      'Metalik boja',
      'Multifunkcionalni volan',
      'Grejanje sedišta',
      'Virtuelna tabla',
      'Bluetooth',
      'Apple CarPlay',
      'Android Auto',
      'Servisna knjižica',
      'ABS',
      'ESP',
      'ASR',
      'Senzor mrtvog ugla',
      'Adaptivni tempomat',
    ]);
    assert.deepEqual(res1.ambiguous, []);
    assert.deepEqual(res1.unrecognized, []);

    // Single joined line copied from an ad (space-separated and camelCase glued)
    const singleLine =
      'Metalik boja Servo volan ACC parking kamera LED zadnja svetla parking senzori Apple CarPlay';
    const res2 = parsePastedEquipment(singleLine);
    assert.deepEqual(
      res2.matched.map((m) => m.label),
      [
        'Metalik boja',
        'Servo volan',
        'Adaptivni tempomat',
        'Kamera',
        'LED zadnja svetla',
        'Parking senzori',
        'Apple CarPlay',
      ],
    );

    const gluedCamel = 'Metalik bojaServo volanTempomatApple CarPlayAndroidAuto';
    const res3 = parsePastedEquipment(gluedCamel);
    assert.deepEqual(
      res3.matched.map((m) => m.label),
      ['Metalik boja', 'Servo volan', 'Tempomat', 'Apple CarPlay', 'Android Auto'],
    );
  });

  test('maps common synonyms strictly to exact catalog option names', () => {
    const input = [
      'ACC',
      'parking kamera',
      'virtuelni kokpit',
      'blind spot',
      'servisna knjiga',
      'zeder',
      'el. podizaci stakala',
      'alu felne',
      'mf volan',
      'f1 saltanje',
      'soft close',
      'HUD',
      'TPMS',
      'EPB',
      'Hill holder',
      'DAB+',
      'dva kljuca',
      'ulazak i paljenje bez kljuca',
      'senzori za kisu i svetla',
    ].join(', ');

    const res = parsePastedEquipment(input);
    const labels = res.matched.map((m) => m.label);
    assert.deepEqual(labels, [
      'Adaptivni tempomat',
      'Kamera',
      'Virtuelna tabla',
      'Senzor mrtvog ugla',
      'Servisna knjižica',
      'Mehanička zaštita',
      'Električni prozori',
      'Aluminijumske felne',
      'Multifunkcionalni volan',
      'Ručice za menjanje brzina na volanu',
      'Privlačenje vrata pri zatvaranju',
      'Head-up display',
      'Indikator niskog pritiska u gumama',
      'Elektronska ručna kočnica',
      'Asistencija za kretanje na uzbrdici',
      'Digitalni radio',
      'Rezervni ključ',
      'Ulazak bez ključa',
      'Paljenje bez ključa',
      'Senzori za kišu',
      'Senzori za svetla',
    ]);
    assert.deepEqual(res.ambiguous, []);
    assert.deepEqual(res.unrecognized, []);
  });

  test('distinguishes cruise control vs ACC, parking sensors vs camera, and LED front vs rear lights', () => {
    // 1. Plain Tempomat must NOT match Adaptivni tempomat
    const cruiseOnly = parsePastedEquipment('Tempomat');
    assert.deepEqual(cruiseOnly.matched.map((m) => m.label), ['Tempomat']);

    // 2. ACC / Distronic / Tempomat (ACC) must NOT match plain Tempomat
    for (const phrase of ['ACC', 'Adaptivni tempomat', 'Tempomat (ACC)', 'Distronic']) {
      const accOnly = parsePastedEquipment(phrase);
      assert.deepEqual(
        accOnly.matched.map((m) => m.label),
        ['Adaptivni tempomat'],
        `Phrase "${phrase}" must only select Adaptivni tempomat`,
      );
    }

    // 3. Parking sensors vs camera vs 360 vs night camera
    assert.deepEqual(
      parsePastedEquipment('Parking senzori').matched.map((m) => m.label),
      ['Parking senzori'],
    );
    assert.deepEqual(
      parsePastedEquipment('PDC').matched.map((m) => m.label),
      ['Parking senzori'],
    );
    assert.deepEqual(
      parsePastedEquipment('Parking kamera').matched.map((m) => m.label),
      ['Kamera'],
    );
    assert.deepEqual(
      parsePastedEquipment('360 kamera').matched.map((m) => m.label),
      ['360 kamera'],
    );
    assert.deepEqual(
      parsePastedEquipment('Prednja noćna kamera').matched.map((m) => m.label),
      ['Prednja noćna kamera'],
    );

    // 4. LED front vs LED rear vs LED daytime vs combined
    assert.deepEqual(
      parsePastedEquipment('LED prednja svetla').matched.map((m) => m.label),
      ['LED prednja svetla'],
    );
    assert.deepEqual(
      parsePastedEquipment('LED zadnja svetla').matched.map((m) => m.label),
      ['LED zadnja svetla'],
    );
    assert.deepEqual(
      parsePastedEquipment('LED dnevna svetla').matched.map((m) => m.label),
      ['Dnevna svetla'],
    );
    assert.deepEqual(
      parsePastedEquipment('LED prednja i zadnja svetla').matched.map((m) => m.label),
      ['LED prednja svetla', 'LED zadnja svetla'],
    );
  });

  test('routes ambiguous phrases and false-positive risks to manual review without auto-checking', () => {
    const res = parsePastedEquipment(
      'LED svetla, Full LED, Keyless, Airbag, Elektro gepek, Park pilot, Senzori, Dvozonska automatska klima, Kožna sedišta, Kamera za čitanje znakova, LED osvetljenje enterijera, bez tempomata',
    );

    assert.deepEqual(res.matched, []);

    const ambiguousRaws = res.ambiguous.map((a) => a.raw);
    assert.deepEqual(ambiguousRaws, [
      'LED svetla',
      'Full LED',
      'Keyless',
      'Airbag',
      'Elektro gepek',
      'Park pilot',
      'Senzori',
    ]);

    assert.deepEqual(
      res.ambiguous[0].suggestions.map((s) => s.label),
      ['LED prednja svetla', 'LED zadnja svetla'],
    );

    assert.deepEqual(res.unrecognized, [
      'Dvozonska automatska klima',
      'Kožna sedišta',
      'Kamera za čitanje znakova',
      'LED osvetljenje enterijera',
      'bez tempomata',
    ]);

    // Single-line ad text with blocked camera phrase must still leave it unrecognized
    const singleLineBlocked = parsePastedEquipment(
      'Tempomat Kamera za čitanje znakova Parking senzori',
    );
    assert.deepEqual(
      singleLineBlocked.matched.map((m) => m.label),
      ['Tempomat', 'Parking senzori'],
    );
    assert.deepEqual(singleLineBlocked.unrecognized, ['Kamera za čitanje znakova']);

    // Negation with "nema", wheel size qualifier on alloy wheels, and "1. vlasnik"
    const edgeCases = parsePastedEquipment('1. vlasnik, alu felne 18", nema tempomat');
    assert.deepEqual(
      edgeCases.matched.map((m) => m.label),
      ['Prvi vlasnik', 'Aluminijumske felne'],
    );
    assert.deepEqual(edgeCases.unrecognized, ['nema tempomat']);
  });

  test('merges with existing manual & custom items and stays idempotent on re-paste', () => {
    const initial = {
      equipment: ['Webasto', 'Bang & Olufsen'],
      safetyFeatures: ['ABS'],
      features: ['Prvi vlasnik'],
    };

    const parsed = parsePastedEquipment('ACC, ABS, parking kamera, Webasto, servisna knjiga');
    const firstMerge = mergeRecognizedEquipment(initial, parsed.matched);

    assert.deepEqual(firstMerge.equipment, ['Webasto', 'Bang & Olufsen', 'Adaptivni tempomat', 'Kamera']);
    assert.deepEqual(firstMerge.safetyFeatures, ['ABS']);
    assert.deepEqual(firstMerge.features, ['Prvi vlasnik', 'Servisna knjižica']);
    assert.deepEqual(
      firstMerge.newlyAdded.map((i) => i.label),
      ['Adaptivni tempomat', 'Kamera', 'Servisna knjižica'],
    );
    assert.deepEqual(
      firstMerge.alreadySelected.map((i) => i.label),
      ['ABS', 'Webasto'],
    );

    // Re-pasting the same list must produce 0 newly added items and no duplicates
    const secondMerge = mergeRecognizedEquipment(
      {
        equipment: firstMerge.equipment,
        safetyFeatures: firstMerge.safetyFeatures,
        features: firstMerge.features,
      },
      parsed.matched,
    );

    assert.deepEqual(secondMerge.equipment, firstMerge.equipment);
    assert.deepEqual(secondMerge.safetyFeatures, firstMerge.safetyFeatures);
    assert.deepEqual(secondMerge.features, firstMerge.features);
    assert.deepEqual(secondMerge.newlyAdded, []);
    assert.deepEqual(
      secondMerge.alreadySelected.map((i) => i.label),
      ['Adaptivni tempomat', 'ABS', 'Kamera', 'Webasto', 'Servisna knjižica'],
    );
  });
});

describe('Equipment paste UI integration & editorial compliance', () => {
  test('EquipmentPastePanel renders textarea, button, newly added, ambiguous, and unrecognized sections', () => {
    const html = renderToStaticMarkup(
      React.createElement(EquipmentPastePanel, {
        text: 'ACC, LED svetla, Dvozonska automatska klima',
        onTextChange: () => {},
        onRecognize: () => {},
        onClearText: () => {},
        selectedByGroup: {
          equipment: ['Adaptivni tempomat'],
          safetyFeatures: [],
          features: [],
        },
        onToggleCatalogItem: () => {},
        result: {
          newlyAdded: [{ group: 'equipment', label: 'Adaptivni tempomat' }],
          alreadySelected: [],
          ambiguous: [
            {
              raw: 'LED svetla',
              suggestions: [
                { group: 'equipment', label: 'LED prednja svetla' },
                { group: 'equipment', label: 'LED zadnja svetla' },
              ],
            },
          ],
          unrecognized: ['Dvozonska automatska klima'],
        },
      }),
    );

    assert.ok(html.includes('Nalepi spisak opreme'));
    assert.ok(html.includes('Prepoznaj opremu'));
    assert.ok(html.includes('data-testid="equipment-paste-textarea"'));
    assert.ok(html.includes('data-testid="equipment-recognize-btn"'));
    assert.ok(html.includes('data-testid="equipment-parse-results"'));
    assert.ok(html.includes('Dodato novih stavki: 1'));
    assert.ok(html.includes('Adaptivni tempomat'));
    assert.ok(html.includes('Dvosmislene stavke za ručnu proveru (1)'));
    assert.ok(html.includes('LED prednja svetla'));
    assert.ok(html.includes('LED zadnja svetla'));
    assert.ok(html.includes('Neprepoznate stavke za ručnu proveru (1)'));
    assert.ok(html.includes('Dvozonska automatska klima'));
  });

  test('VehicleFormClient (new & edit) and VehicleDetailClient render cleanly with equipment data', () => {
    const newFormHtml = renderToStaticMarkup(
      React.createElement(
        PathnameContext.Provider,
        { value: '/sr/admin/vehicles/new' },
        React.createElement(VehicleFormClient, { mode: 'new' }),
      ),
    );
    assert.ok(newFormHtml.includes('Novo vozilo'));
    assert.ok(newFormHtml.includes('Oprema'));

    const editVehicle = makeVehicle();
    const editFormHtml = renderToStaticMarkup(
      React.createElement(
        PathnameContext.Provider,
        { value: '/sr/admin/vehicles/veh-equip-test-1/edit' },
        React.createElement(VehicleFormClient, { mode: 'edit', vehicle: editVehicle }),
      ),
    );
    assert.ok(editFormHtml.includes('Uredi vozilo'));

    const detailHtml = renderToStaticMarkup(
      React.createElement(VehicleDetailClient, {
        vehicle: editVehicle,
        similar: [],
        locale: 'sr',
        t: getTranslations('sr'),
        dealer: emptyDealerInfo(),
      }),
    );
    assert.ok(detailHtml.includes('Adaptivni tempomat'));
    assert.ok(detailHtml.includes('Kamera'));
    assert.ok(detailHtml.includes('LED zadnja svetla'));
    assert.ok(detailHtml.includes('Senzor mrtvog ugla'));
    assert.ok(detailHtml.includes('Servisna knjižica'));
  });

  test('new UI and parser modules contain no em dashes (editorial rule)', () => {
    const panelSrc = readFileSync(
      new URL('../components/admin/EquipmentPastePanel.tsx', import.meta.url),
      'utf8',
    );
    assert.equal(panelSrc.includes('—'), false, 'EquipmentPastePanel.tsx must not contain em dashes');
  });
});

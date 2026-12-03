import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

describe('UX-002 Mobile Gallery Landscape Support', () => {
  test('PWA manifest allows both portrait and landscape orientations (orientation: any)', () => {
    const manifestRaw = readFileSync(new URL('../public/manifest.json', import.meta.url), 'utf8');
    const manifest = JSON.parse(manifestRaw) as { orientation?: string };

    assert.equal(manifest.orientation, 'any');
    assert.notEqual(manifest.orientation, 'portrait-primary');
    assert.notEqual(manifest.orientation, 'portrait');
  });

  test('Service Worker cache version is bumped to refresh cached manifest.json', () => {
    const swSrc = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
    assert.ok(swSrc.includes("CACHE_NAME = 'mad-app-shell-v3'"));
  });

  test('Root viewport enables viewportFit cover for landscape safe-area insets', () => {
    const layoutSrc = readFileSync(new URL('../app/layout.tsx', import.meta.url), 'utf8');
    assert.ok(layoutSrc.includes("viewportFit: 'cover'"));
    assert.ok(layoutSrc.includes("width: 'device-width'"));
    assert.ok(layoutSrc.includes('initialScale: 1'));
  });

  test('VehicleDetailClient lightbox uses dvh/dvw, safe-area insets, object-contain, scroll lock, and never forces orientation lock', () => {
    const detailSrc = readFileSync(
      new URL('../components/vehicle/VehicleDetailClient.tsx', import.meta.url),
      'utf8',
    );

    // Dynamic viewport sizing & safe-area support
    assert.ok(detailSrc.includes('data-testid="vehicle-lightbox"'));
    assert.ok(detailSrc.includes('h-[100dvh] w-[100dvw]'));
    assert.ok(detailSrc.includes('overflow-hidden overscroll-none'));
    assert.ok(detailSrc.includes('env(safe-area-inset-top)'));
    assert.ok(detailSrc.includes('env(safe-area-inset-bottom)'));
    assert.ok(detailSrc.includes('env(safe-area-inset-left)'));
    assert.ok(detailSrc.includes('env(safe-area-inset-right)'));
    assert.ok(detailSrc.includes('object-contain'));

    // Desktop sizing & watermark preserved
    assert.ok(detailSrc.includes('lg:max-h-[90vh] lg:max-w-[90vw]'));
    assert.ok(detailSrc.includes('vehicle-watermark vehicle-watermark-lightbox'));

    // Controls above header/PWA banner (z-[70])
    assert.ok(detailSrc.includes('z-[70]'));
    assert.ok(detailSrc.includes('data-testid="lightbox-close"'));
    assert.ok(detailSrc.includes('data-testid="lightbox-prev"'));
    assert.ok(detailSrc.includes('data-testid="lightbox-next"'));
    assert.ok(detailSrc.includes('data-testid="lightbox-counter"'));

    // Scroll lock & keyboard accessibility
    assert.ok(detailSrc.includes("document.body.style.overflow = 'hidden'"));
    assert.ok(detailSrc.includes("event.key === 'Escape'"));
    assert.ok(detailSrc.includes("event.key === 'ArrowRight'"));
    assert.ok(detailSrc.includes("event.key === 'ArrowLeft'"));

    // Multi-touch & vertical scroll guard on swipe
    assert.ok(detailSrc.includes('e.touches.length !== 1'));
    assert.ok(detailSrc.includes('Math.abs(dx) <= Math.abs(dy)'));

    // Never force orientation lock via Screen Orientation API
    assert.equal(detailSrc.includes('screen.orientation.lock'), false);
  });
});

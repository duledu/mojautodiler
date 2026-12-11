import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';

const EXPECTED_REVIEWS = [
  {
    name: 'Nikola Stevanović',
    vehicle: 'Škoda Octavia',
    image: '/reviews/skoda-octavia-nikola.jpeg',
    filePath: '../public/reviews/skoda-octavia-nikola.jpeg',
    quote:
      'Kad sam pogledao Octaviju uživo, bila je kao nova. Cena je bila odlična za to godište, a prodavac je bio ljubazan. Mogao sam da proverim auto kako sam želeo, a prodavac mi je i pomogao oko provere. To mi je baš značilo.',
  },
  {
    name: 'Vladica Mihajlovic',
    vehicle: 'BMW X1',
    image: '/reviews/bmw-x1-vlajce.jpeg',
    filePath: '../public/reviews/bmw-x1-vlajce.jpeg',
    quote:
      'BMW X1 sam našao preko MojAutoDilera dok sam bio u inostranstvu. U oglasu je sve bilo jasno, a dogovor s prodavcem mi je ulio dovoljno poverenja da supruga ode po auto. Pomogao joj je oko dokumentacije i svega što je trebalo, pa joj je ostalo samo da ode po tablice. Hvala vam!',
  },
  {
    name: 'Bojan Jovanović',
    vehicle: 'Volkswagen Tiguan',
    image: '/reviews/vw-tiguan-boki.jpeg',
    filePath: '../public/reviews/vw-tiguan-boki.jpeg',
    quote:
      'Dugo sam tražio auto i obišao dobar deo Srbije. Na kraju sam našao baš ono što je pisalo u oglasu: auto bez rđe i u odličnom stanju. Bio je na ime kupca, a prodavac mi je pomogao oko papira. Sve smo završili za pola sata. Svaka čast i hvala!',
  },
] as const;

const REMOVED_ORIGINALS = [
  '/reviews/nikola.jpeg',
  '/reviews/vlajce.jpeg',
  '/reviews/boki.jpeg',
] as const;

describe('Homepage customer reviews replacement', () => {
  test('all three vehicle photos exist on disk and are non-empty', () => {
    for (const item of EXPECTED_REVIEWS) {
      const stat = statSync(new URL(item.filePath, import.meta.url));
      assert.ok(stat.isFile() && stat.size > 1024, `${item.image} must exist and be non-empty`);
    }
  });

  test('app/[locale]/page.tsx includes exact buyer reviews, paired photos, model alt text, and no placeholder authors', () => {
    const src = readFileSync(new URL('../app/[locale]/page.tsx', import.meta.url), 'utf8');

    for (const placeholder of ['Milan P.', 'Jelena M.', 'Arben K.', 'Korisnik platforme', ...REMOVED_ORIGINALS]) {
      assert.equal(src.includes(placeholder), false, `Removed text/path "${placeholder}" must not be referenced`);
    }

    for (const rel of ['../public/reviews/nikola.jpeg', '../public/reviews/vlajce.jpeg', '../public/reviews/boki.jpeg']) {
      assert.equal(existsSync(new URL(rel, import.meta.url)), false, `Unblurred original ${rel} must not exist in public/reviews`);
    }

    for (const item of EXPECTED_REVIEWS) {
      assert.ok(src.includes(item.name), `Missing buyer name: ${item.name}`);
      assert.ok(src.includes(item.vehicle), `Missing vehicle model: ${item.vehicle}`);
      assert.ok(src.includes(item.image), `Missing photo path: ${item.image}`);
      assert.ok(src.includes(item.quote), `Missing exact quote for ${item.name}`);
      assert.ok(
        src.includes(`${item.vehicle} kupljena preko MojAutoDilera`) ||
          src.includes(`${item.vehicle} kupljen preko MojAutoDilera`),
        `Missing model-specific alt text for ${item.vehicle}`,
      );
    }

    // Extract reviews section markup and confirm quote text is never truncated with line-clamp
    const sectionStart = src.indexOf('data-testid="homepage-reviews-section"');
    assert.ok(sectionStart !== -1, 'Missing data-testid="homepage-reviews-section"');
    const sectionEnd = src.indexOf('</section>', sectionStart);
    const reviewsSectionSrc = src.slice(sectionStart, sectionEnd);
    assert.equal(reviewsSectionSrc.includes('line-clamp'), false, 'Review text must not be clamped/truncated');
    assert.ok(reviewsSectionSrc.includes('OptimizedImage'), 'Reviews section must render vehicle photos via OptimizedImage');
    assert.ok(reviewsSectionSrc.includes('containerClassName="max-w-5xl"'), 'Reviews subtitle must use wider max-w-5xl container');
    assert.ok(reviewsSectionSrc.includes('subtitleClassName="text-balance"'), 'Reviews subtitle must use text-wrap: balance');
  });
});

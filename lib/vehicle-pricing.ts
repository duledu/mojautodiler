/**
 * Pure domain helpers for vehicle price changes ("Promeni cenu" / crossed-out old price).
 *
 * Persistence uses a dedicated internal tag token (`price_old:<positiveNumber>`)
 * inside the existing `Vehicle.tags` PostgreSQL `text[]` column, matching the
 * zero-migration pattern used by `hp_order:*`, `cv:*`, and `badge:sold`.
 *
 * `Vehicle.price` always remains the active/current selling price so filtering,
 * sorting, and structured data stay accurate. When `previousPrice` is set and
 * differs from `price`, the UI displays the old price crossed out and the new
 * price highlighted in red.
 */

export const PREVIOUS_PRICE_TAG_PREFIX = 'price_old:';

const PREVIOUS_PRICE_TAG_REGEX = /^price_old:(\d+(?:\.\d+)?)$/i;

/** Normalizes a candidate previous price to a positive finite number, or null when unset/invalid. */
export function normalizePreviousPrice(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.round(parsed * 100) / 100;
}

/** Extracts the stored previous (crossed-out) price from a vehicle's tags, or null if unset. */
export function extractPreviousPrice(
  tags: readonly string[] | null | undefined,
): number | null {
  if (!Array.isArray(tags)) return null;
  for (const tag of tags) {
    if (typeof tag !== 'string') continue;
    const match = PREVIOUS_PRICE_TAG_REGEX.exec(tag.trim());
    if (match) {
      const parsed = normalizePreviousPrice(match[1]);
      if (parsed !== null) return parsed;
    }
  }
  return null;
}

/**
 * Returns a new tags array with any previous `price_old:*` entry removed and,
 * when `previousPrice` is a valid positive number, `price_old:<value>` appended
 * while preserving all unrelated system and user tags in order.
 */
export function withPreviousPriceTag(
  tags: readonly string[] | null | undefined,
  previousPrice: number | null | undefined,
): string[] {
  const cleaned = (Array.isArray(tags) ? tags : []).filter(
    (tag) =>
      typeof tag === 'string' &&
      !tag.trim().toLowerCase().startsWith(PREVIOUS_PRICE_TAG_PREFIX),
  );
  const normalized = normalizePreviousPrice(previousPrice);
  if (normalized !== null) {
    cleaned.push(`${PREVIOUS_PRICE_TAG_PREFIX}${normalized}`);
  }
  return cleaned;
}

/**
 * Returns true when a vehicle should display a crossed-out old price above a
 * red new price (i.e. `previousPrice` is a valid positive number different from `price`).
 */
export function hasPriceChange(
  vehicle: { readonly price: number; readonly previousPrice?: number | null },
): boolean {
  const prev = normalizePreviousPrice(vehicle.previousPrice);
  return prev !== null && prev !== vehicle.price;
}

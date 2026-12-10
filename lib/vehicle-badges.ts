/**
 * Pure domain helpers for the visual-only "PRODATO" vehicle badge (`badge:sold`).
 *
 * Persistence uses a dedicated internal tag token (`badge:sold`) inside the
 * existing `Vehicle.tags` PostgreSQL `text[]` column, matching the zero-migration
 * pattern used by `hp_order:*` and `cv:*`.
 *
 * Enabling or disabling this badge is strictly visual and never changes
 * `Vehicle.status`, inventory visibility, URLs, prices, or homepage ordering.
 */

export const SOLD_BADGE_TAG = 'badge:sold';

/** Returns true when a vehicle's tags array enables the visual "PRODATO" badge. */
export function hasSoldBadgeTag(
  tags: readonly string[] | null | undefined,
): boolean {
  if (!Array.isArray(tags)) return false;
  return tags.some(
    (tag) => typeof tag === 'string' && tag.trim().toLowerCase() === SOLD_BADGE_TAG,
  );
}

/**
 * Returns a new tags array with any `badge:sold` entry removed and, when
 * `enabled` is true, `badge:sold` appended at the end while preserving all
 * unrelated system and public tags (`hp_order:*`, `cv:*`, user tags) in order.
 */
export function withSoldBadgeTag(
  tags: readonly string[] | null | undefined,
  enabled: boolean,
): string[] {
  const cleaned = (Array.isArray(tags) ? tags : []).filter(
    (tag) => typeof tag === 'string' && tag.trim().toLowerCase() !== SOLD_BADGE_TAG,
  );
  if (enabled) {
    cleaned.push(SOLD_BADGE_TAG);
  }
  return cleaned;
}

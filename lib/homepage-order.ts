/**
 * Pure domain helpers for UX-001.1: Homepage "Polovni automobili" ordering.
 *
 * Persistence uses a dedicated tag token (`hp_order:<positiveInt>`) inside the
 * existing `Vehicle.tags` PostgreSQL `text[]` column — matching the existing
 * zero-migration pattern used by `cv:with_vin` / `cv:no_vin`. This avoids any
 * destructive or risky schema migration while giving atomic, typed ordering.
 */

export const HOMEPAGE_VEHICLE_LIMIT = 12;
export const HOMEPAGE_ORDER_TAG_PREFIX = 'hp_order:';
const INTERNAL_TAG_PREFIXES = [HOMEPAGE_ORDER_TAG_PREFIX, 'cv:', 'badge:', 'price_old:'] as const;

const ORDER_TAG_REGEX = /^hp_order:([1-9]\d*)$/;

/** Returns true for internal system tags (`hp_order:*`, `cv:*`, `badge:*`, `price_old:*`) hidden from admin TagInput UI. */
export function isInternalVehicleTag(tag: string): boolean {
  const normalized = tag.trim().toLowerCase();
  return INTERNAL_TAG_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

/** Strips internal system tags (`hp_order:*`, `cv:*`, `badge:*`) while preserving all public/user tags. */
export function stripInternalVehicleTags(
  tags: readonly string[] | null | undefined,
): string[] {
  if (!Array.isArray(tags)) return [];
  return tags.filter((tag) => typeof tag === 'string' && !isInternalVehicleTag(tag));
}

/** Extracts the positive integer homepage sort position from a vehicle's tags, or null if unset. */
export function extractHomepageSortOrder(
  tags: readonly string[] | null | undefined,
): number | null {
  if (!Array.isArray(tags)) return null;
  for (const tag of tags) {
    const match = ORDER_TAG_REGEX.exec(tag);
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isSafeInteger(parsed) && parsed > 0) return parsed;
    }
  }
  return null;
}

/**
 * Returns a new tags array with any previous `hp_order:*` tag removed and,
 * when `order` is a positive integer, the new `hp_order:<order>` tag appended.
 * All unrelated tags (e.g. `cv:with_vin`, `cv:no_vin`) are preserved untouched.
 */
export function withHomepageSortOrderTag(
  tags: readonly string[] | null | undefined,
  order: number | null,
): string[] {
  const cleaned = (Array.isArray(tags) ? tags : []).filter(
    (tag) => !tag.startsWith(HOMEPAGE_ORDER_TAG_PREFIX),
  );
  if (order !== null && Number.isSafeInteger(order) && order > 0) {
    cleaned.push(`${HOMEPAGE_ORDER_TAG_PREFIX}${order}`);
  }
  return cleaned;
}

export interface HomepageSortableVehicle {
  readonly id: string;
  readonly status: string;
  readonly homepageSortOrder?: number | null;
  readonly showcase?: boolean;
  readonly createdAt: string | Date;
  readonly updatedAt?: string | Date;
}

function toTimestamp(value: string | Date | undefined): number {
  if (!value) return 0;
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isNaN(ms) ? 0 : ms;
}

/**
 * Normalizes both Prisma raw enum statuses (`AVAILABLE`, `SOLD`, `HIDDEN`, `RESERVED`)
 * and app-level statuses (`active`, `sold`, `hidden`, `draft`) into a single canonical
 * lowercase value so client and server always compute identical ordering and revision tokens.
 */
export function normalizeHomepageStatus(status: string): 'active' | 'sold' | 'hidden' | 'draft' {
  switch (status) {
    case 'AVAILABLE':
    case 'active':
      return 'active';
    case 'SOLD':
    case 'sold':
      return 'sold';
    case 'HIDDEN':
    case 'hidden':
      return 'hidden';
    case 'RESERVED':
    case 'draft':
      return 'draft';
    default:
      return 'active';
  }
}

/**
 * Deduplicates vehicles by ID and orders them according to UX-001.1 rules:
 * 1. Only active (`active` / `AVAILABLE`) vehicles are eligible for the public homepage.
 * 2. Vehicles with a manual `homepageSortOrder` come first (ascending 1, 2, 3...).
 * 3. Newly added vehicles without a manual order are placed after manually ordered
 *    vehicles, sorted newest-first (`createdAt` desc).
 * 4. Inactive/sold/deleted vehicles are excluded and subsequent active vehicles
 *    automatically fill the freed slots up to `limit` (default 12).
 */
export function sortVehiclesForHomepage<T extends HomepageSortableVehicle>(
  vehicles: readonly T[],
  limit: number = HOMEPAGE_VEHICLE_LIMIT,
): T[] {
  const seen = new Set<string>();
  const active: T[] = [];

  for (const v of vehicles) {
    if (seen.has(v.id)) continue;
    const isActive = normalizeHomepageStatus(v.status) === 'active';
    if (!isActive) continue;
    seen.add(v.id);
    active.push(v);
  }

  const hasAnyManualOrder = active.some(
    (v) => typeof v.homepageSortOrder === 'number' && v.homepageSortOrder > 0,
  );

  const sorted = [...active].sort((a, b) => {
    if (hasAnyManualOrder) {
      const aOrder =
        typeof a.homepageSortOrder === 'number' && a.homepageSortOrder > 0
          ? a.homepageSortOrder
          : Number.POSITIVE_INFINITY;
      const bOrder =
        typeof b.homepageSortOrder === 'number' && b.homepageSortOrder > 0
          ? b.homepageSortOrder
          : Number.POSITIVE_INFINITY;

      if (aOrder !== bOrder) return aOrder - bOrder;
    } else {
      // Default order when no manual ordering has been saved:
      // preserve showcase-first priority if any active vehicles are marked showcase
      const aShowcase = a.showcase ? 1 : 0;
      const bShowcase = b.showcase ? 1 : 0;
      if (aShowcase !== bShowcase) return bShowcase - aShowcase;
    }

    const timeDiff = toTimestamp(b.createdAt) - toTimestamp(a.createdAt);
    if (timeDiff !== 0) return timeDiff;
    return a.id.localeCompare(b.id);
  });

  return sorted.slice(0, Math.max(0, limit));
}

/**
 * Orders ALL vehicles (including inactive/sold/draft/hidden) for the Admin
 * homepage ordering panel so admins see manually ordered vehicles first,
 * followed by unordered vehicles (active first, then newest).
 */
export function sortAllVehiclesForAdminOrder<T extends HomepageSortableVehicle>(
  vehicles: readonly T[],
): T[] {
  const seen = new Set<string>();
  const unique: T[] = [];
  for (const v of vehicles) {
    if (seen.has(v.id)) continue;
    seen.add(v.id);
    unique.push(v);
  }

  return unique.sort((a, b) => {
    const aOrder =
      typeof a.homepageSortOrder === 'number' && a.homepageSortOrder > 0
        ? a.homepageSortOrder
        : Number.POSITIVE_INFINITY;
    const bOrder =
      typeof b.homepageSortOrder === 'number' && b.homepageSortOrder > 0
        ? b.homepageSortOrder
        : Number.POSITIVE_INFINITY;

    if (aOrder !== bOrder) return aOrder - bOrder;

    const aActive = normalizeHomepageStatus(a.status) === 'active' ? 0 : 1;
    const bActive = normalizeHomepageStatus(b.status) === 'active' ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;

    const timeDiff = toTimestamp(b.createdAt) - toTimestamp(a.createdAt);
    if (timeDiff !== 0) return timeDiff;
    return a.id.localeCompare(b.id);
  });
}

/**
 * Computes a deterministic concurrency revision token for the current vehicle order.
 * Prevents two admins from silently overwriting each other's changes.
 */
export function computeHomepageOrderRevision(
  vehicles: readonly HomepageSortableVehicle[],
): string {
  const ordered = sortAllVehiclesForAdminOrder(vehicles);
  return ordered
    .map((v) => `${v.id}:${v.homepageSortOrder ?? 0}:${normalizeHomepageStatus(v.status)}`)
    .join('|');
}

export type OrderValidationResult =
  | { readonly ok: true; readonly ids: string[] }
  | { readonly ok: false; readonly error: string };

/**
 * Server-side validation for `PUT /api/admin/vehicles/homepage-order`.
 * Rejects non-arrays, empty lists, duplicates, malformed IDs, and unknown IDs.
 */
export function validateHomepageOrderPayload(
  orderedVehicleIds: unknown,
  existingVehicleIds: readonly string[],
): OrderValidationResult {
  if (!Array.isArray(orderedVehicleIds)) {
    return { ok: false, error: 'Lista redosleda vozila mora biti niz ID-jeva.' };
  }
  if (orderedVehicleIds.length === 0) {
    return { ok: false, error: 'Lista redosleda vozila ne može biti prazna.' };
  }

  const existingSet = new Set(existingVehicleIds);
  const seen = new Set<string>();
  const validated: string[] = [];

  for (const rawId of orderedVehicleIds) {
    if (typeof rawId !== 'string' || rawId.trim().length === 0) {
      return { ok: false, error: 'Neispravan ID vozila u listi redosleda.' };
    }
    const id = rawId.trim();
    if (seen.has(id)) {
      return { ok: false, error: `Dupliran ID vozila u redosledu: ${id}` };
    }
    if (!existingSet.has(id)) {
      return { ok: false, error: `Vozilo sa ID-jem "${id}" ne postoji u bazi.` };
    }
    seen.add(id);
    validated.push(id);
  }

  return { ok: true, ids: validated };
}

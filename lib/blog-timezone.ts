export const BELGRADE_TIME_ZONE = 'Europe/Belgrade';

function parseDateSafe(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Formats a date/ISO string in Europe/Belgrade timezone for editorial UI.
 */
export function formatBelgradeDateTime(
  value: Date | string | null | undefined,
  options?: { readonly includeTimeZoneLabel?: boolean },
): string {
  const date = parseDateSafe(value);
  if (!date) return '';

  const formatted = new Intl.DateTimeFormat('sr-Latn-RS', {
    timeZone: BELGRADE_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);

  return options?.includeTimeZoneLabel ? `${formatted} (${BELGRADE_TIME_ZONE})` : formatted;
}

function getTimeZoneParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }
  const hour = map.hour === '24' ? '00' : map.hour;
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(hour),
    minute: Number(map.minute),
    second: Number(map.second),
    yearStr: map.year,
    monthStr: map.month,
    dayStr: map.day,
    hourStr: hour,
    minuteStr: map.minute,
  };
}

/**
 * Converts a UTC Date/ISO string into `YYYY-MM-DDTHH:mm` in Europe/Belgrade
 * for `<input type="datetime-local">`.
 */
export function utcIsoToBelgradeInputValue(value: Date | string | null | undefined): string {
  const date = parseDateSafe(value);
  if (!date) return '';
  const p = getTimeZoneParts(date, BELGRADE_TIME_ZONE);
  return `${p.yearStr}-${p.monthStr}-${p.dayStr}T${p.hourStr}:${p.minuteStr}`;
}

/**
 * Converts a `YYYY-MM-DDTHH:mm` wall-clock string interpreted in `Europe/Belgrade`
 * (correctly handling CET/CEST DST transitions) into a UTC ISO string.
 */
export function belgradeInputValueToUtcIso(localValue: string): string | null {
  const trimmed = localValue.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);

  if (
    month < 1 || month > 12 ||
    day < 1 || day > 31 ||
    hour < 0 || hour > 23 ||
    minute < 0 || minute > 59
  ) {
    return null;
  }

  const targetAsUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  // Two-pass offset refinement resolves CET (+01:00) and CEST (+02:00) accurately
  let candidateMs = targetAsUtcMs;
  for (let i = 0; i < 3; i++) {
    const p = getTimeZoneParts(new Date(candidateMs), BELGRADE_TIME_ZONE);
    const renderedUtcMs = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, 0);
    const diffMs = targetAsUtcMs - renderedUtcMs;
    if (diffMs === 0) break;
    candidateMs += diffMs;
  }

  const finalDate = new Date(candidateMs);
  return Number.isNaN(finalDate.getTime()) ? null : finalDate.toISOString();
}

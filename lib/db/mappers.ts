/**
 * Mappers between Prisma DB types and the app-level TypeScript types.
 *
 * Prisma uses uppercase enums (AVAILABLE, SOLD, …) while the existing
 * UI code uses lowercase Serbian strings ('active', 'sold', …).  These
 * pure functions bridge that gap so every other module stays unaware of
 * the difference.
 */

import type {
  Vehicle as PrismaVehicle,
  VehicleMedia   as PrismaVehicleMedia,
  Lead    as PrismaLead,
  Dealer  as PrismaDealer,
  DealerSettings as PrismaSettings,
  VehicleStatus  as PrismaVehicleStatus,
  LeadStatus     as PrismaLeadStatus,
  VatMode        as PrismaVatMode,
  DealerStatus   as PrismaDealerStatus,
} from '@prisma/client';
import type { Dealer, DealerStatus, Vehicle, VehicleStatus, VatMode } from '@/types/vehicle';
import { sanitizeImageUrl } from '@/lib/utils';
import { extractHomepageSortOrder } from '@/lib/homepage-order';
import { hasSoldBadgeTag } from '@/lib/vehicle-badges';
import { extractPreviousPrice } from '@/lib/vehicle-pricing';
import type { Lead as AppLead, LeadStatus as AppLeadStatus, LeadIntent, PreferredContactChannel } from '@/types/lead';

// ─── Vehicle status ────────────────────────────────────────────────────────────

export function toDbVehicleStatus(s: VehicleStatus): PrismaVehicleStatus {
  const map: Record<VehicleStatus, PrismaVehicleStatus> = {
    active:  'AVAILABLE',
    draft:   'RESERVED',
    sold:    'SOLD',
    hidden:  'HIDDEN',
  };
  return map[s] ?? 'AVAILABLE';
}

export function toAppVehicleStatus(s: PrismaVehicleStatus): VehicleStatus {
  const map: Record<PrismaVehicleStatus, VehicleStatus> = {
    AVAILABLE: 'active',
    RESERVED:  'draft',
    SOLD:      'sold',
    HIDDEN:    'hidden',
  };
  return map[s] ?? 'active';
}

export function toDbVatMode(s: VatMode | undefined): PrismaVatMode {
  const allowed: readonly VatMode[] = ['INCLUDED', 'EXCLUDED', 'NONE'];
  const value = s ?? 'NONE';
  return allowed.includes(value) ? (value as PrismaVatMode) : 'NONE';
}

export function toAppVatMode(s: PrismaVatMode | null | undefined): VatMode {
  const allowed: readonly VatMode[] = ['INCLUDED', 'EXCLUDED', 'NONE'];
  const value = s ?? 'NONE';
  return allowed.includes(value as VatMode) ? (value as VatMode) : 'NONE';
}

// ─── Lead status ───────────────────────────────────────────────────────────────

export function toDbLeadStatus(s: AppLeadStatus): PrismaLeadStatus {
  const map: Record<AppLeadStatus, PrismaLeadStatus> = {
    novo:        'NEW',
    kontaktiran: 'CONTACTED',
    zakazano:    'SCHEDULED',
    rezervisano: 'RESERVED',
    prodato:     'SOLD',
    izgubljeno:  'LOST',
  };
  return map[s] ?? 'NEW';
}

export function toAppLeadStatus(s: PrismaLeadStatus): AppLeadStatus {
  const map: Record<PrismaLeadStatus, AppLeadStatus> = {
    NEW:       'novo',
    CONTACTED: 'kontaktiran',
    SCHEDULED: 'zakazano',
    RESERVED:  'rezervisano',
    SOLD:      'prodato',
    LOST:      'izgubljeno',
    CLOSED:    'izgubljeno',
    SPAM:      'izgubljeno',
  };
  return map[s] ?? 'novo';
}

export function toDbDealerStatus(s: DealerStatus | undefined): PrismaDealerStatus {
  return s === 'hidden' ? 'HIDDEN' : 'ACTIVE';
}

export function toAppDealerStatus(s: PrismaDealerStatus): DealerStatus {
  return s === 'HIDDEN' ? 'hidden' : 'active';
}

export function toAppDealer(d: PrismaDealer): Dealer {
  return {
    id:           d.id,
    name:         d.name,
    slug:         d.slug,
    logo:         d.logo ?? undefined,
    phone:        d.phone,
    viber:        d.viber ?? undefined,
    instagram:    d.instagram ?? undefined,
    facebook:     d.facebook ?? undefined,
    location:     d.location,
    address:      d.address ?? undefined,
    locationName:       d.locationName ?? undefined,
    googleMapsEmbedUrl: d.googleMapsEmbedUrl ?? undefined,
    googleMapsUrl:      d.googleMapsUrl ?? undefined,
    description:  d.description ?? undefined,
    workingHours: d.workingHours ?? undefined,
    isVerified:   d.isVerified,
    status:       toAppDealerStatus(d.status),
    createdAt:    d.createdAt.toISOString(),
    updatedAt:    d.updatedAt.toISOString(),
  };
}

// ─── Vehicle ───────────────────────────────────────────────────────────────────

export function toAppVehicle(
  v: PrismaVehicle & { dealer?: PrismaDealer | null; media?: PrismaVehicleMedia[] },
): Vehicle {
  // Uploaded videos live in VehicleMedia (type='video'); embeds stay in videoUrl.
  const videos = (v.media ?? [])
    .filter((m) => m.type === 'video')
    .map((m) => ({
      id:        m.id,
      url:       m.url,
      r2Key:     m.r2Key ?? undefined,
      mimeType:  m.mimeType ?? undefined,
      sizeBytes: m.sizeBytes ?? undefined,
    }));

  return {
    id:            v.id,
    slug:          v.slug,
    title:         v.title,
    brand:         v.brand,
    model:         v.model,
    generation:    v.generation ?? undefined,
    year:          v.year,
    mileage:       v.mileage,
    price:         v.price,
    previousPrice: extractPreviousPrice(v.tags),
    currency:      v.currency as Vehicle['currency'],
    vatMode:       toAppVatMode(v.vatMode),
    fuelType:      v.fuelType as Vehicle['fuelType'],
    transmission:  v.transmission as Vehicle['transmission'],
    drivetrain:    v.drivetrain as Vehicle['drivetrain'],
    bodyType:      v.bodyType as Vehicle['bodyType'],
    condition:     v.condition as Vehicle['condition'],
    engineSize:    v.engineSize ?? undefined,
    horsepower:    v.horsepower ?? undefined,
    kilowatts:     v.kilowatts ?? undefined,
    doors:         v.doors,
    seats:         v.seats,
    color:         v.color,
    interiorColor: v.interiorColor ?? undefined,
    vin:           v.vin ?? undefined,
    carVerticalVinMode: ((v as { carVerticalVinMode?: string | null }).carVerticalVinMode === 'WITH_VIN' ||
      (Array.isArray(v.tags) && v.tags.includes('cv:with_vin'))
        ? 'WITH_VIN'
        : 'NO_VIN') as Vehicle['carVerticalVinMode'],
    registration:  v.registration ?? undefined,
    origin:        v.origin ?? undefined,
    description:   v.description,
    dealerNotes:   v.dealerNotes ?? undefined,
    equipment:     v.equipment,
    safetyFeatures: v.safetyFeatures,
    features:      v.features,
    images:        v.images
      .map(sanitizeImageUrl)
      .filter((url): url is string => url !== null)
      .map((url, i) => ({
        id:    `img-${v.id}-${i}`,
        url,
        alt:   v.title,
        order: i + 1,
      })),
    videoUrl:      v.videoUrl ?? undefined,
    videos:        videos.length > 0 ? videos : undefined,
    status:        toAppVehicleStatus(v.status),
    featured:      v.featured,
    showcase:      v.showcase,
    onSale:        v.onSale,
    soldBadge:     hasSoldBadgeTag(v.tags),
    homepageSortOrder: extractHomepageSortOrder(v.tags),
    tags:          v.tags,
    dealerId:      v.dealerId ?? undefined,
    dealer:        v.dealer ? toAppDealer(v.dealer) : undefined,
    contactPhone:  v.contactPhone ?? undefined,
    contactViber:  v.contactViber ?? undefined,
    contactName:   v.contactName ?? undefined,
    // seoSlug mirrors slug so the edit form pre-fills the SEO slug input correctly
    seoSlug:       v.slug,
    createdAt:     v.createdAt.toISOString(),
    updatedAt:     v.updatedAt.toISOString(),
  } as unknown as Vehicle;
}

// ─── Lead ──────────────────────────────────────────────────────────────────────

export function toAppLead(l: PrismaLead): AppLead {
  return {
    id:           l.id,
    type:         (l.type ?? 'contact') as AppLead['type'],
    status:       toAppLeadStatus(l.status),
    vehicleId:    l.vehicleId ?? undefined,
    vehicleTitle: l.vehicleTitle ?? undefined,
    dealerId:     l.dealerId ?? undefined,
    dealerName:   l.dealerName ?? undefined,
    intent:       (l.intent ?? 'general_inquiry') as LeadIntent,
    preferredContactChannel: (l.preferredContactChannel ?? 'web') as PreferredContactChannel,
    name:         l.name,
    phone:        l.phone,
    email:        l.email ?? undefined,
    message:      l.message,
    source:       (l.source ?? 'web') as AppLead['source'],
    attribution:  l.attribution ?? undefined,
    createdAt:    l.createdAt.toISOString(),
  };
}

// ─── DealerSettings ────────────────────────────────────────────────────────────

export type DealerInfo = {
  name: string;
  phone: string;      // tel: action
  smsPhone: string;   // sms: action (may be same as phone or separate)
  viber: string;      // viber://chat?number= action
  email: string;      // mailto: action
  address: string;
  workingHours: string;
  facebook: string;   // external URL
  instagram: string;  // external URL
  mapUrl: string;     // external URL
};

/** Empty dealer — used when DB is unavailable or row doesn't exist yet. */
export function emptyDealerInfo(): DealerInfo {
  return {
    name: 'Moj Auto Diler',
    phone: '',
    smsPhone: '',
    viber: '',
    email: '',
    address: '',
    workingHours: '',
    facebook: '',
    instagram: '',
    mapUrl: '',
  };
}

function normalizeDealerName(name: string | null | undefined): string {
  const value = (name || '').trim();
  const retiredBrand = /Auto.?Ferari/i;
  const retiredLocation = /Pre(?:š|s)evo/i;
  if (!value || /^Moj[ae] Auto Diler$/.test(value) || retiredBrand.test(value)) {
    return 'Moj Auto Diler';
  }
  return value
    .replace(/Moj[ae] Auto Diler/g, 'Moj Auto Diler')
    .replace(retiredBrand, 'Moj Auto Diler')
    .replace(retiredLocation, '')
    .trim();
}

function normalizeDealerCity(city: string | null | undefined): string {
  const value = (city || '').trim();
  return /^Pre(?:š|s)evo$/i.test(value) ? '' : value;
}

export function normalizeDealerAddress(address: string | null | undefined, city?: string | null): string {
  const parts = [address, city]
    .flatMap((value) => (value || '').split(','))
    .map((part) => part.trim())
    .filter(Boolean)
    .filter((part) => !/^Pre(?:š|s)evo$/i.test(part));

  return parts.length > 0 ? Array.from(new Set(parts)).join(', ') : '';
}

export function toAppDealerInfo(s: PrismaSettings): DealerInfo {
  return {
    name:         normalizeDealerName(s.businessName),
    phone:        s.phone           || '',
    smsPhone:     s.smsPhone        || '',
    viber:        s.viber           || '',
    email:        s.email           || '',
    address:      normalizeDealerAddress(s.address, normalizeDealerCity(s.city)),
    workingHours: s.workingHours    || '',
    facebook:     s.facebookUrl     || '',
    instagram:    s.instagramUrl    || '',
    mapUrl:       s.mapUrl          || '',
  };
}

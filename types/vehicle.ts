export type FuelType = 'benzin' | 'dizel' | 'hibrid' | 'elektricni' | 'lpg' | 'cng';
export type TransmissionType = 'manuelni' | 'automatski' | 'poluautomatski';
export type DrivetrainType = 'prednji' | 'zadnji' | '4x4' | 'awd';
export type BodyType = 'limuzina' | 'hatchback' | 'karavan' | 'suv' | 'kupe' | 'kabriolet' | 'van' | 'pickup';
export type VehicleStatus = 'active' | 'sold' | 'hidden' | 'draft';
export type DealerStatus = 'active' | 'hidden';
export type VehicleCondition = 'novo' | 'polovno' | 'uvoz';
export type CarVerticalVinMode = 'WITH_VIN' | 'NO_VIN';
export type Currency = 'EUR' | 'RSD' | 'USD';
export type VatMode = 'INCLUDED' | 'EXCLUDED' | 'NONE';

export interface Dealer {
  id: string;
  name: string;
  slug: string;
  logo?: string;
  phone: string;
  viber?: string;
  instagram?: string;
  facebook?: string;
  location: string;
  address?: string;
  locationName?: string;
  googleMapsEmbedUrl?: string;
  googleMapsUrl?: string;
  description?: string;
  workingHours?: string;
  isVerified: boolean;
  status: DealerStatus;
  createdAt: string;
  updatedAt: string;
}

export interface VehicleImage {
  id: string;
  url: string;
  alt: string;
  order: number;
}

/** An uploaded MP4 clip stored in R2 (VehicleMedia row with type='video'). */
export interface VehicleVideo {
  id: string;
  url: string;
  r2Key?: string;
  mimeType?: string;
  sizeBytes?: number;
}

export interface Vehicle {
  id: string;
  slug: string;
  title: string;
  brand: string;
  model: string;
  generation?: string;
  year: number;
  mileage: number;
  price: number;
  previousPrice?: number | null; // Optional crossed-out old price shown above the new red price
  currency: Currency;
  vatMode: VatMode;
  fuelType: FuelType;
  transmission: TransmissionType;
  drivetrain: DrivetrainType;
  bodyType: BodyType;
  engineSize?: number;
  horsepower?: number;
  kilowatts?: number;
  doors: number;
  seats: number;
  color: string;
  interiorColor?: string;
  vin?: string;
  carVerticalVinMode?: CarVerticalVinMode;
  registration?: string;
  origin?: string;
  condition: VehicleCondition;
  description: string;
  equipment: string[];
  safetyFeatures: string[];
  features: string[];
  images: VehicleImage[];
  videos?: VehicleVideo[];
  videoUrl?: string;        // single YouTube / Instagram URL or embed code
  status: VehicleStatus;
  featured?: boolean;   // homepage hero (max 1 at a time)
  showcase?: boolean;   // "Aktuelna premium selekcija" grid (multiple allowed)
  onSale?: boolean;     // "AKCIJA" / "OFERTË" promo badge
  soldBadge?: boolean;  // Visual-only "Prodato" badge (does not alter vehicle status, SEO, or inventory visibility)
  homepageSortOrder?: number | null; // manual homepage "Polovni automobili" sort position (1-based)
  tags?: string[];
  dealerNotes?: string;
  dealerId?: string;
  dealer?: Dealer;
  contactPhone?: string;
  contactViber?: string;
  contactName?: string;
  seoSlug?: string;
  createdAt: string;
  updatedAt: string;
}

export interface VehicleFilters {
  brand?: string;
  model?: string;
  yearFrom?: number;
  yearTo?: number;
  priceFrom?: number;
  priceTo?: number;
  mileageFrom?: number;
  mileageTo?: number;
  fuelType?: FuelType;
  transmission?: TransmissionType;
  bodyType?: BodyType;
  dealerId?: string;
}

export type SortOption = 'newest' | 'price_asc' | 'price_desc' | 'year_desc' | 'mileage_asc';

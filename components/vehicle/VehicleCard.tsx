import Link from 'next/link';
import { Building2, Calendar, Camera, Fuel, Gauge, MapPin, Settings2, ShieldCheck } from 'lucide-react';
import { Vehicle } from '@/types/vehicle';
import { Locale, TranslationKeys } from '@/lib/i18n';
import { cn, formatMileage, formatPrice, formatVatMode } from '@/lib/utils';
import { hasPriceChange } from '@/lib/vehicle-pricing';
import OptimizedImage from '@/components/ui/OptimizedImage';
import PremiumVehiclePlaceholder from '@/components/vehicle/PremiumVehiclePlaceholder';
import { getVehicleTrustBadges, TrustBadges } from '@/components/vehicle/TrustBadges';
import VehicleStatusBadge from '@/components/vehicle/VehicleStatusBadge';
import { VehiclePromoBadge } from '@/components/vehicle/VehiclePromoBadge';
import VehicleCardLinkCta from '@/components/vehicle/VehicleCardLinkCta';

interface VehicleCardProps {
  readonly vehicle: Vehicle;
  readonly locale: Locale;
  readonly t: TranslationKeys;
  /**
   * When true, renders a compact card layout below 768px (< md) designed for
   * 2-column mobile grids (homepage and inventory) while keeping the exact
   * tablet/desktop layout from 768px (md+) upward. Defaults to false so all
   * other pages remain completely untouched.
   */
  readonly mobileCompact?: boolean;
}

export default function VehicleCard({
  vehicle,
  locale,
  t,
  mobileCompact = false,
}: VehicleCardProps) {
  const mainImage = vehicle.images[0]?.url || '';
  const isSold = vehicle.status === 'sold';
  const trustBadges = getVehicleTrustBadges(vehicle).slice(0, 2);
  const vatText = formatVatMode(vehicle.vatMode, t);
  const cardCopy = t.vehicleCard;

  const compactPrimarySpec = [
    vehicle.year ? `${vehicle.year}.` : null,
    typeof vehicle.mileage === 'number' ? formatMileage(vehicle.mileage) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const compactSecondarySpec = [
    t.fuel[vehicle.fuelType] || null,
    t.transmission[vehicle.transmission] || null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Link
      href={`/${locale}/vehicle/${vehicle.slug}`}
      className={cn(
        'group block h-full min-w-0',
        mobileCompact && 'rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 md:rounded-3xl'
      )}
    >
      <article
        data-mobile-compact={mobileCompact ? 'true' : undefined}
        className={cn(
          'vehicle-card flex h-full flex-col overflow-hidden rounded-2xl border border-[var(--color-border)] bg-white',
          mobileCompact
            ? 'shadow-[0_6px_20px_rgba(15,15,20,0.06)] md:rounded-3xl md:shadow-[0_10px_34px_rgba(15,15,20,0.07)]'
            : 'shadow-[0_8px_28px_rgba(15,15,20,0.065)] sm:rounded-3xl sm:shadow-[0_10px_34px_rgba(15,15,20,0.07)]',
          isSold && 'opacity-70'
        )}
      >
        {/* Image */}
        <div
          className={cn(
            'relative w-full overflow-hidden bg-[var(--color-surface-2)]',
            mobileCompact ? 'aspect-[4/3] md:aspect-[16/10]' : 'aspect-[16/9] sm:aspect-[16/10]'
          )}
        >
          {mainImage ? (
            <OptimizedImage
              src={mainImage}
              alt={`${vehicle.title} ${vehicle.year}`}
              width={800}
              height={mobileCompact ? 600 : 500}
              quality={75}
              loading="lazy"
              sizes={
                mobileCompact
                  ? '(min-width: 1280px) 25vw, 50vw'
                  : '(min-width: 1280px) 25vw, (min-width: 640px) 50vw, 100vw'
              }
              className="card-image absolute inset-0 h-full w-full object-cover object-center"
              fallback={<PremiumVehiclePlaceholder className="card-image" />}
            />
          ) : (
            <PremiumVehiclePlaceholder className="card-image" />
          )}
          <div className="absolute inset-0 bg-black/10" />

          {isSold && (
            <VehicleStatusBadge
              vehicle={vehicle}
              locale={locale}
              compact
              className={
                mobileCompact
                  ? 'absolute left-2 top-2 px-1.5 py-0.5 text-[9px] md:left-3 md:top-3 md:px-2.5 md:py-1 md:text-[10px]'
                  : 'absolute left-3 top-3'
              }
            />
          )}
          {!isSold && (vehicle.soldBadge || vehicle.onSale || vehicle.featured) && (
            <div
              className={cn(
                'absolute flex flex-col items-start gap-1',
                mobileCompact ? 'left-2 top-2 md:left-3 md:top-3' : 'left-3 top-3'
              )}
            >
              {vehicle.soldBadge && (
                <VehiclePromoBadge
                  variant="sold"
                  locale={locale}
                  compact
                  className={
                    mobileCompact
                      ? 'px-1.5 py-0.5 text-[9px] md:px-2.5 md:py-1 md:text-[10px]'
                      : undefined
                  }
                />
              )}
              {vehicle.onSale && (
                <VehiclePromoBadge
                  variant="akcija"
                  locale={locale}
                  compact
                  className={
                    mobileCompact
                      ? 'px-1.5 py-0.5 text-[9px] md:px-2.5 md:py-1 md:text-[10px]'
                      : undefined
                  }
                />
              )}
              {!vehicle.onSale && !vehicle.soldBadge && vehicle.featured && (
                <VehiclePromoBadge
                  variant="featured"
                  locale={locale}
                  compact
                  className={mobileCompact ? 'hidden md:inline-flex' : undefined}
                />
              )}
            </div>
          )}

          {vehicle.images.length > 1 && (
            <div
              className={cn(
                'absolute flex items-center rounded-full bg-black/55 text-white backdrop-blur-sm',
                mobileCompact
                  ? 'bottom-1.5 right-1.5 gap-0.5 px-1.5 py-0.5 text-[10px] font-medium md:bottom-2.5 md:right-2.5 md:gap-1 md:px-2 md:py-1 md:text-[11px] md:font-normal'
                  : 'bottom-2.5 right-2.5 gap-1 px-2 py-1 text-[11px]'
              )}
            >
              <Camera size={11} aria-hidden="true" />
              <span>{vehicle.images.length}</span>
            </div>
          )}
        </div>

        {/* Body */}
        <div
          className={cn(
            'flex flex-1 flex-col',
            mobileCompact ? 'p-2.5 min-[390px]:p-3 md:p-4' : 'p-3 min-[390px]:p-3.5 sm:p-4'
          )}
        >
          <div
            className={cn(
              'flex flex-col',
              mobileCompact
                ? 'mb-1.5 gap-1 md:mb-3 md:min-h-[3.75rem] md:flex-row md:items-start md:justify-between md:gap-3'
                : 'mb-2.5 gap-1.5 min-[360px]:flex-row min-[360px]:items-start min-[360px]:justify-between min-[360px]:gap-2.5 sm:mb-3 sm:min-h-[3.75rem] sm:gap-3'
            )}
          >
            <div className={cn('min-w-0', mobileCompact && 'min-h-[2.3em] md:min-h-0')}>
              <h3
                className={cn(
                  'line-clamp-2 font-bold text-[var(--color-text)] transition-colors group-hover:text-[var(--accent-dark)]',
                  mobileCompact
                    ? 'text-[12.5px] min-[390px]:text-[13px] md:text-sm md:leading-snug'
                    : 'text-[13px] leading-snug min-[390px]:text-sm'
                )}
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {vehicle.title}
              </h3>
              <p
                className={cn(
                  'mt-0.5 truncate text-[var(--color-text-muted)]',
                  mobileCompact ? 'hidden text-xs md:block' : 'text-[11px] min-[390px]:text-xs'
                )}
              >
                {vehicle.generation || vehicle.model}
              </p>
            </div>
            <div
              className={cn(
                'shrink-0 text-left',
                mobileCompact ? 'md:text-right' : 'min-[360px]:text-right'
              )}
            >
              {hasPriceChange(vehicle) && (
                <div
                  data-testid="vehicle-previous-price"
                  className={cn(
                    'whitespace-nowrap font-semibold leading-tight text-[var(--color-text)] opacity-75 line-through',
                    mobileCompact
                      ? 'text-[11px] min-[390px]:text-[11.5px] md:text-xs'
                      : 'text-xs'
                  )}
                >
                  {formatPrice(vehicle.previousPrice as number, vehicle.currency)}
                </div>
              )}
              <div
                data-testid={hasPriceChange(vehicle) ? 'vehicle-new-price' : undefined}
                className={cn(
                  'whitespace-nowrap font-black leading-tight',
                  hasPriceChange(vehicle) ? 'text-red-600' : 'text-[var(--accent-dark)]',
                  mobileCompact
                    ? 'text-[14px] min-[390px]:text-[15px] md:text-base'
                    : 'text-[15px] min-[390px]:text-base'
                )}
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {formatPrice(vehicle.price, vehicle.currency)}
              </div>
              {vatText && (
                <div
                  className={cn(
                    'text-[11px] text-[var(--color-text-muted)]',
                    mobileCompact && 'hidden md:block'
                  )}
                >
                  {vatText}
                </div>
              )}
            </div>
          </div>

          {/* Compact 2-line mobile specs (shown only below 768px when mobileCompact is enabled) */}
          {mobileCompact && (compactPrimarySpec || compactSecondarySpec) && (
            <div
              data-testid="vehicle-card-compact-specs"
              className="mt-auto space-y-0.5 pt-1 text-[11px] leading-[1.35] text-[var(--color-text-muted)] min-[390px]:text-[11.5px] md:hidden"
            >
              {compactPrimarySpec && <p className="truncate font-medium text-[var(--color-text-2)]">{compactPrimarySpec}</p>}
              {compactSecondarySpec && <p className="truncate">{compactSecondarySpec}</p>}
            </div>
          )}

          {/* Specs grid (desktop/tablet, or always when mobileCompact is false) */}
          <div className={cn('grid-cols-2 gap-1.5', mobileCompact ? 'hidden md:grid' : 'grid')}>
            <Spec icon={<Calendar size={11} />} value={`${vehicle.year}. ${t.vehicle.yearShort}`} />
            <Spec icon={<Gauge size={11} />} value={formatMileage(vehicle.mileage)} />
            <Spec icon={<Fuel size={11} />} value={t.fuel[vehicle.fuelType]} />
            <Spec icon={<Settings2 size={11} />} value={t.transmission[vehicle.transmission]} />
          </div>

          <TrustBadges
            locale={locale}
            badges={trustBadges}
            compact
            className={mobileCompact ? 'mt-4 hidden md:flex' : 'mt-3 sm:mt-4'}
          />

          <div
            className={cn(
              'flex-wrap items-center gap-1.5',
              mobileCompact ? 'mt-4 mb-5 hidden md:flex' : 'mt-3 mb-4 flex sm:mt-4 sm:mb-5'
            )}
          >
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-black text-[var(--accent-dark)] sm:py-1">
              <Building2 size={11} />
              {cardCopy.partnerDealer}
            </span>
            {vehicle.dealer?.isVerified && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-black text-emerald-700 sm:py-1">
                <ShieldCheck size={11} />
                {cardCopy.verified}
              </span>
            )}
          </div>

          {/* Footer */}
          <div
            className={cn(
              'mt-auto items-center justify-between border-t border-[var(--color-border)]',
              mobileCompact ? 'hidden pt-4 md:flex' : 'flex pt-3 sm:pt-4'
            )}
          >
            <div className="flex min-w-0 items-center gap-1 text-[11px] text-[var(--color-text-muted)] min-[390px]:text-xs">
              <MapPin size={11} className="shrink-0" />
              <span className="truncate">{vehicle.dealer?.location || cardCopy.defaultLocation}</span>
            </div>
            <VehicleCardLinkCta
              label={cardCopy.view}
              pendingLabel={locale === 'sq' ? 'Duke hapur…' : 'Otvaram…'}
            />
          </div>
        </div>
      </article>
    </Link>
  );
}

function Spec({ icon, value }: { readonly icon: React.ReactNode; readonly value: string }) {
  return (
    <div className="flex min-h-7 items-center gap-1.5 rounded-lg bg-[var(--color-surface-2)] px-2 text-[10px] text-[var(--color-text-2)] min-[390px]:min-h-8 min-[390px]:px-2.5 min-[390px]:text-[11px] sm:text-xs">
      <span className="shrink-0 text-[var(--accent)]">{icon}</span>
      <span className="truncate">{value}</span>
    </div>
  );
}

'use client';

import { useState, useEffect } from 'react';
import { Vehicle } from '@/types/vehicle';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Plus, Search, Filter, Edit2, Trash2, EyeOff, Eye,
  CheckCircle, Car, ChevronDown, MoreVertical, ArrowUpDown, Star, StarOff, LayoutGrid, ListOrdered, TrendingDown,
} from 'lucide-react';
import HomepageOrderPanel from './HomepageOrderPanel';
import { formatPrice } from '@/lib/utils';
import { hasPriceChange, normalizePreviousPrice } from '@/lib/vehicle-pricing';

interface Props {
  readonly vehicles: Vehicle[];
}

const statusConfig: Record<string, { label: string; cls: string }> = {
  active: { label: 'Aktivan', cls: 'bg-green-50 text-green-700 border border-green-200' },
  sold:   { label: 'Prodat',  cls: 'bg-blue-50 text-blue-700 border border-blue-200' },
  hidden: { label: 'Skriven', cls: 'bg-gray-100 text-gray-500 border border-gray-200' },
  draft:  { label: 'Draft',   cls: 'bg-amber-50 text-amber-700 border border-amber-200' },
};

type SortKey = 'title' | 'price' | 'year' | 'createdAt';

function ToggleVisibilityButton({
  status,
  vehicleId,
  onToggle,
}: {
  readonly status: string;
  readonly vehicleId: string;
  readonly onToggle: (id: string, newStatus: Vehicle['status']) => void;
}) {
  if (status === 'active') {
    return (
      <button
        type="button"
        onClick={() => onToggle(vehicleId, 'hidden')}
        className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-(--color-text-2) hover:text-(--color-text) hover:bg-(--color-surface-2) transition-colors"
      >
        <EyeOff size={13} className="text-(--color-text-muted)" />
        Sakrij vozilo
      </button>
    );
  }
  if (status === 'hidden') {
    return (
      <button
        type="button"
        onClick={() => onToggle(vehicleId, 'active')}
        className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-(--color-text-2) hover:text-(--color-text) hover:bg-(--color-surface-2) transition-colors"
      >
        <Eye size={13} className="text-green-600" />
        Prikaži vozilo
      </button>
    );
  }
  return null;
}

function SortButton({
  col, label, sortKey, onSort,
}: {
  readonly col: SortKey;
  readonly label: string;
  readonly sortKey: SortKey;
  readonly onSort: (key: SortKey) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSort(col)}
      className="flex items-center gap-1 text-xs font-semibold text-(--color-text-muted) hover:text-(--color-text) transition-colors group"
    >
      {label}
      <ArrowUpDown
        size={11}
        className={sortKey === col ? 'text-(--color-gold)' : 'opacity-0 group-hover:opacity-100'}
      />
    </button>
  );
}

function persistVehicleStatus(id: string, status: Vehicle['status']) {
  fetch(`/api/admin/vehicles/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  }).catch(console.error);
}

function persistVehicleDelete(id: string) {
  fetch(`/api/admin/vehicles/${id}`, { method: 'DELETE' }).catch(console.error);
}

function persistVehicleHero(id: string, featured: boolean) {
  fetch(`/api/admin/vehicles/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ featured }),
  }).catch(console.error);
}

function persistVehicleShowcase(id: string, showcase: boolean) {
  fetch(`/api/admin/vehicles/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ showcase }),
  }).catch(console.error);
}

export default function AdminVehiclesClient({ vehicles: initialVehicles }: Props) {
  const pathname = usePathname();
  const locale = pathname.split('/')[1] || 'sr';
  const [vehicles, setVehicles] = useState(initialVehicles);
  const [activeTab, setActiveTab] = useState<'inventory' | 'homepage-order'>('inventory');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sortKey, setSortKey] = useState<SortKey>('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  // Viewport-relative anchor for the fixed-position dropdown (avoids overflow-hidden clipping)
  const [menuAnchor, setMenuAnchor] = useState<{ top: number; right: number } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [priceModalVehicle, setPriceModalVehicle] = useState<Vehicle | null>(null);
  const [modalOldPrice, setModalOldPrice] = useState<string>('');
  const [modalNewPrice, setModalNewPrice] = useState<string>('');
  const [savingPrice, setSavingPrice] = useState<boolean>(false);

  const openPriceModal = (vehicle: Vehicle) => {
    setPriceModalVehicle(vehicle);
    setModalOldPrice(
      normalizePreviousPrice(vehicle.previousPrice)
        ? String(vehicle.previousPrice)
        : String(vehicle.price),
    );
    setModalNewPrice(String(vehicle.price));
    closeMenu();
  };

  const savePriceChange = async (clearOldPrice: boolean) => {
    if (!priceModalVehicle) return;
    const nextPrice = Number(modalNewPrice);
    if (!Number.isFinite(nextPrice) || nextPrice <= 0) return;
    const nextPreviousPrice = clearOldPrice ? null : normalizePreviousPrice(modalOldPrice);

    setSavingPrice(true);
    try {
      const res = await fetch(`/api/admin/vehicles/${priceModalVehicle.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          price: nextPrice,
          previousPrice: nextPreviousPrice,
        }),
      });
      if (res.ok) {
        setVehicles((prev) =>
          prev.map((v) =>
            v.id === priceModalVehicle.id
              ? { ...v, price: nextPrice, previousPrice: nextPreviousPrice }
              : v,
          ),
        );
        setPriceModalVehicle(null);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSavingPrice(false);
    }
  };

  const closeMenu = () => {
    setOpenMenu(null);
    setMenuAnchor(null);
  };

  const openMenuFor = (vehicleId: string, e: React.MouseEvent<HTMLButtonElement>) => {
    if (openMenu === vehicleId) { closeMenu(); return; }
    const r = e.currentTarget.getBoundingClientRect();
    setMenuAnchor({ top: r.bottom + 4, right: window.innerWidth - r.right });
    setOpenMenu(vehicleId);
  };

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(key); setSortDir('asc'); }
  };

  const filtered = vehicles
    .filter((v) => {
      const q = search.toLowerCase();
      if (q && !v.title.toLowerCase().includes(q) && !v.brand.toLowerCase().includes(q)) return false;
      if (statusFilter !== 'all' && v.status !== statusFilter) return false;
      return true;
    })
    .sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === 'string' && typeof bv === 'string') {
        return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
      }
      const an = typeof av === 'number' ? av : 0;
      const bn = typeof bv === 'number' ? bv : 0;
      return sortDir === 'asc' ? an - bn : bn - an;
    });

  const toggleStatus = (id: string, newStatus: Vehicle['status']) => {
    setVehicles((vs) => vs.map((v) => (v.id === id ? { ...v, status: newStatus } : v)));
    closeMenu();
    persistVehicleStatus(id, newStatus);
  };

  const deleteVehicle = (id: string) => {
    setVehicles((vs) => vs.filter((v) => v.id !== id));
    setConfirmDelete(null);
    persistVehicleDelete(id);
  };

  // Hero: at most one vehicle has featured=true at a time (enforced server-side too)
  const setHero = (id: string) => {
    setVehicles((vs) => vs.map((v) => ({ ...v, featured: v.id === id })));
    closeMenu();
    persistVehicleHero(id, true);
  };

  const removeHero = (id: string) => {
    setVehicles((vs) => vs.map((v) => (v.id === id ? { ...v, featured: false } : v)));
    closeMenu();
    persistVehicleHero(id, false);
  };

  // Showcase: multiple vehicles can be in the premium selection grid simultaneously
  const addToShowcase = (id: string) => {
    setVehicles((vs) => vs.map((v) => (v.id === id ? { ...v, showcase: true } : v)));
    closeMenu();
    persistVehicleShowcase(id, true);
  };

  const removeFromShowcase = (id: string) => {
    setVehicles((vs) => vs.map((v) => (v.id === id ? { ...v, showcase: false } : v)));
    closeMenu();
    persistVehicleShowcase(id, false);
  };

  const counts = {
    all: vehicles.length,
    active: vehicles.filter((v) => v.status === 'active').length,
    sold: vehicles.filter((v) => v.status === 'sold').length,
    hidden: vehicles.filter((v) => v.status === 'hidden').length,
    draft: vehicles.filter((v) => v.status === 'draft').length,
  };

  // Close the dropdown when the user scrolls or resizes — the fixed position
  // becomes stale after either event.
  useEffect(() => {
    if (!openMenu) return;
    const close = () => { setOpenMenu(null); setMenuAnchor(null); };
    window.addEventListener('scroll', close, { capture: true, passive: true });
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, { capture: true });
      window.removeEventListener('resize', close);
    };
  }, [openMenu]);

  return (
    <div className="space-y-5 p-3 min-[390px]:space-y-6 min-[390px]:p-4 sm:p-6 lg:p-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-(--accent-dark)">Inventar placa</p>
          <h1
            className="mt-2 text-3xl font-black text-(--color-text)"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Vozila
          </h1>
          <p className="mt-2 text-sm text-(--color-text-muted)">{vehicles.length} vozila u inventaru</p>
        </div>
        <Link
          href={`/${locale}/admin/vehicles/new`}
          className="btn-gold inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm"
        >
          <Plus size={15} />
          Dodaj vozilo
        </Link>
      </div>

      {/* View Switcher: Inventory List vs Homepage Ordering */}
      <div className="flex flex-wrap items-center gap-2 border-b border-(--color-border) pb-3">
        <button
          type="button"
          data-testid="admin-tab-inventory"
          onClick={() => setActiveTab('inventory')}
          className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-4 text-xs font-bold transition sm:text-sm ${
            activeTab === 'inventory'
              ? 'bg-(--color-text) text-white shadow-xs'
              : 'border border-(--color-border) bg-white text-(--color-text-2) hover:border-(--accent-border) hover:text-(--color-text)'
          }`}
        >
          <Car size={15} />
          Lista vozila ({vehicles.length})
        </button>
        <button
          type="button"
          data-testid="admin-tab-homepage-order"
          onClick={() => setActiveTab('homepage-order')}
          className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-4 text-xs font-bold transition sm:text-sm ${
            activeTab === 'homepage-order'
              ? 'bg-(--accent) text-white shadow-xs'
              : 'border border-(--accent-border) bg-(--accent-soft) text-(--accent-dark) hover:bg-(--accent) hover:text-white'
          }`}
        >
          <ListOrdered size={15} />
          Redosled automobila na početnoj stranici
        </button>
      </div>

      {activeTab === 'homepage-order' ? (
        <HomepageOrderPanel
          vehicles={vehicles}
          onVehiclesUpdated={(updated) => setVehicles(updated)}
        />
      ) : (
      <>
      {/* Filter bar */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-(--color-text-muted)" />
          <input
            type="text"
            placeholder="Pretraži po brendu ili nazivu..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input-premium w-full rounded-2xl py-3 pl-9 pr-4 text-sm"
          />
        </div>
        <div className="relative">
          <Filter size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-(--color-text-muted)" />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="input-premium w-full cursor-pointer appearance-none rounded-2xl py-3 pl-9 pr-8 text-sm sm:w-64"
          >
            <option value="all">Svi ({counts.all})</option>
            <option value="active">Aktivni ({counts.active})</option>
            <option value="sold">Prodani ({counts.sold})</option>
            <option value="hidden">Skriveni ({counts.hidden})</option>
            <option value="draft">Draft ({counts.draft})</option>
          </select>
          <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-(--color-text-muted) pointer-events-none" />
        </div>
      </div>

      {/* Mobile cards */}
      <div className="grid gap-3 md:hidden">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-(--color-border) bg-white px-6 py-16 text-center shadow-sm">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-(--color-border) bg-(--color-surface-2)">
              <Car size={20} className="text-(--color-text-muted)" />
            </div>
            <p className="font-semibold text-(--color-text)" style={{ fontFamily: 'var(--font-display)' }}>
              Nema vozila
            </p>
            <p className="mt-1 text-sm text-(--color-text-muted)">Promijenite filter ili dodajte novo vozilo</p>
          </div>
        ) : (
          filtered.map((v) => (
            <article key={v.id} className="rounded-3xl border border-(--color-border) bg-white p-3.5 shadow-sm min-[390px]:p-4">
              <div className="flex gap-2.5 min-[390px]:gap-3">
                {v.images[0]?.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={v.images[0].url}
                    alt={v.title}
                    className="h-18 w-20 shrink-0 rounded-2xl object-cover min-[390px]:h-20 min-[390px]:w-24"
                  />
                ) : (
                  <div className="flex h-18 w-20 shrink-0 items-center justify-center rounded-2xl border border-(--color-border) bg-(--color-surface-2) min-[390px]:h-20 min-[390px]:w-24">
                    <Car size={18} className="text-(--color-text-muted)" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {v.featured && (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-(--accent-border) bg-(--accent-soft) px-1.5 py-px text-[9px] font-black uppercase tracking-wide text-(--accent-dark)">
                            <Star size={7} fill="currentColor" />
                            Hero
                          </span>
                        )}
                        {v.showcase && (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-blue-200 bg-blue-50 px-1.5 py-px text-[9px] font-black uppercase tracking-wide text-blue-700">
                            <LayoutGrid size={7} />
                            Selekcija
                          </span>
                        )}
                        {v.soldBadge && (
                          <span
                            data-testid="admin-vehicle-sold-badge-pill"
                            className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-red-200 bg-red-50 px-1.5 py-px text-[9px] font-black uppercase tracking-wide text-red-700"
                          >
                            Značka: Prodato
                          </span>
                        )}
                        <h2 className="line-clamp-2 text-sm font-bold leading-snug text-(--color-text)">{v.title}</h2>
                      </div>
                      <p className="mt-1 text-xs text-(--color-text-muted)">
                        {v.year} · {v.mileage.toLocaleString('sr-RS')} km
                      </p>
                      {v.dealer && <p className="mt-1 truncate text-[11px] font-bold text-(--accent-dark)">{v.dealer.name}</p>}
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold ${statusConfig[v.status]?.cls ?? statusConfig.hidden.cls}`}>
                      {statusConfig[v.status]?.label ?? v.status}
                    </span>
                  </div>
                  {hasPriceChange(v) ? (
                    <div className="mt-3" data-testid="admin-vehicle-reduced-price">
                      <p className="text-xs font-semibold text-(--color-text-muted) line-through">
                        {formatPrice(v.previousPrice as number, v.currency)}
                      </p>
                      <p className="text-sm font-black text-red-600">
                        {formatPrice(v.price, v.currency)}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-3 text-sm font-black text-(--color-gold-dark)">
                      {v.price.toLocaleString('sr-RS')} {v.currency}
                    </p>
                  )}
                </div>
              </div>

              {/* 2×2 action grid — fits down to 320px without overflow */}
              <div className="mt-4 grid grid-cols-2 gap-1.5 border-t border-(--color-border) pt-4 min-[390px]:gap-2">
                <Link
                  href={`/${locale}/admin/vehicles/${v.id}/edit`}
                  className="touch-target inline-flex items-center justify-center gap-1 rounded-xl border border-(--color-border) text-[11px] font-bold text-(--color-text-muted) min-[390px]:gap-1.5 min-[390px]:text-xs"
                >
                  <Edit2 size={13} />
                  Uredi
                </Link>
                {v.status === 'active' || v.status === 'hidden' ? (
                  <button
                    type="button"
                    onClick={() => toggleStatus(v.id, v.status === 'active' ? 'hidden' : 'active')}
                    className="touch-target inline-flex items-center justify-center gap-1 rounded-xl border border-(--color-border) text-[11px] font-bold text-(--color-text-muted) min-[390px]:gap-1.5 min-[390px]:text-xs"
                  >
                    {v.status === 'active' ? <EyeOff size={13} /> : <Eye size={13} />}
                    {v.status === 'active' ? 'Sakrij' : 'Prikazi'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => toggleStatus(v.id, 'active')}
                    className="touch-target inline-flex items-center justify-center gap-1 rounded-xl border border-(--color-border) text-[11px] font-bold text-(--color-text-muted) min-[390px]:gap-1.5 min-[390px]:text-xs"
                  >
                    <Eye size={13} />
                    Aktiviraj
                  </button>
                )}
                {v.featured ? (
                  <button
                    type="button"
                    onClick={() => removeHero(v.id)}
                    className="touch-target inline-flex items-center justify-center gap-1 rounded-xl border border-(--accent-border) bg-(--accent-soft) text-[11px] font-bold text-(--accent-dark) min-[390px]:gap-1.5 min-[390px]:text-xs"
                  >
                    <StarOff size={13} />
                    Ukloni hero
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setHero(v.id)}
                    className="touch-target inline-flex items-center justify-center gap-1 rounded-xl border border-(--color-border) text-[11px] font-bold text-(--color-text-muted) min-[390px]:gap-1.5 min-[390px]:text-xs"
                  >
                    <Star size={13} />
                    Postavi hero
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setConfirmDelete(v.id)}
                  className="touch-target inline-flex items-center justify-center gap-1 rounded-xl border border-red-200 bg-red-50 text-[11px] font-bold text-red-600 min-[390px]:gap-1.5 min-[390px]:text-xs"
                >
                  <Trash2 size={13} />
                  Obrisi
                </button>
                <button
                  type="button"
                  onClick={() => openPriceModal(v)}
                  className="touch-target col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50/70 text-[11px] font-bold text-red-700 min-[390px]:text-xs"
                >
                  <TrendingDown size={13} />
                  Promeni cenu
                </button>
                {/* Showcase spans the full 2-col width as a 5th action */}
                {v.showcase ? (
                  <button
                    type="button"
                    onClick={() => removeFromShowcase(v.id)}
                    className="touch-target col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 text-[11px] font-bold text-blue-700 min-[390px]:text-xs"
                  >
                    <LayoutGrid size={13} />
                    Ukloni iz premium selekcije
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => addToShowcase(v.id)}
                    className="touch-target col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl border border-(--color-border) text-[11px] font-bold text-(--color-text-muted) min-[390px]:text-xs"
                  >
                    <LayoutGrid size={13} />
                    Dodaj u premium selekciju
                  </button>
                )}
              </div>
            </article>
          ))
        )}
      </div>

      {/* Desktop table */}
      <div className="hidden overflow-hidden rounded-3xl border border-(--color-border) bg-white shadow-sm md:block">
        <div className="overflow-x-auto">
          <div className="min-w-195">
            {/* Table header */}
            <div className="grid grid-cols-[2fr_1fr_1fr_1fr_72px] gap-4 border-b border-(--color-border) bg-(--color-surface-2) px-5 py-3.5">
              <SortButton col="title" label="Vozilo" sortKey={sortKey} onSort={handleSort} />
              <SortButton col="price" label="Cena" sortKey={sortKey} onSort={handleSort} />
              <SortButton col="year" label="Godište" sortKey={sortKey} onSort={handleSort} />
              <span className="text-xs font-semibold text-(--color-text-muted)">Status</span>
              <span className="text-xs font-semibold text-(--color-text-muted) text-right">Akcije</span>
            </div>

            {filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="w-12 h-12 rounded-2xl bg-(--color-surface-2) border border-(--color-border) flex items-center justify-center mb-4">
                  <Car size={20} className="text-(--color-text-muted)" />
                </div>
                <p className="font-semibold text-(--color-text)" style={{ fontFamily: 'var(--font-display)' }}>
                  Nema vozila
                </p>
                <p className="text-(--color-text-muted) text-sm mt-1">Promijenite filter ili dodajte novo vozilo</p>
              </div>
            ) : (
              <div className="divide-y divide-(--color-border)">
                {filtered.map((v) => (
                  <div
                    key={v.id}
                    className="grid grid-cols-[2fr_1fr_1fr_1fr_72px] gap-4 px-5 py-4 items-center hover:bg-(--color-surface-2) transition-colors group"
                  >
                    {/* Vehicle */}
                    <div className="flex items-center gap-3 min-w-0">
                      {v.images[0]?.url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={v.images[0].url}
                          alt={v.title}
                          className="w-14 h-10 object-cover rounded-xl shrink-0"
                        />
                      ) : (
                        <div className="w-14 h-10 rounded-xl bg-(--color-surface-2) border border-(--color-border) shrink-0 flex items-center justify-center">
                          <Car size={15} className="text-(--color-text-muted)" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {v.featured && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-(--accent-border) bg-(--accent-soft) px-1.5 py-px text-[9px] font-black uppercase tracking-wide text-(--accent-dark)">
                              <Star size={7} fill="currentColor" />
                              Hero
                            </span>
                          )}
                          {v.showcase && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-blue-200 bg-blue-50 px-1.5 py-px text-[9px] font-black uppercase tracking-wide text-blue-700">
                              <LayoutGrid size={7} />
                              Selekcija
                            </span>
                          )}
                          {v.soldBadge && (
                            <span
                              data-testid="admin-vehicle-sold-badge-pill"
                              className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-red-200 bg-red-50 px-1.5 py-px text-[9px] font-black uppercase tracking-wide text-red-700"
                            >
                              Značka: Prodato
                            </span>
                          )}
                          <p className="text-sm font-semibold text-(--color-text) truncate">{v.title}</p>
                        </div>
                        <p className="text-xs text-(--color-text-muted) mt-0.5">
                          {v.mileage.toLocaleString('sr-RS')} km · {v.fuelType}
                        </p>
                        {v.dealer && <p className="mt-0.5 truncate text-[11px] font-bold text-(--accent-dark)">{v.dealer.name}</p>}
                      </div>
                    </div>

                    {/* Price */}
                    {hasPriceChange(v) ? (
                      <div data-testid="admin-vehicle-reduced-price">
                        <p className="text-xs font-semibold leading-tight text-(--color-text-muted) line-through">
                          {formatPrice(v.previousPrice as number, v.currency)}
                        </p>
                        <p className="text-sm font-black leading-tight text-red-600">
                          {formatPrice(v.price, v.currency)}
                        </p>
                      </div>
                    ) : (
                      <p className="text-sm font-bold text-(--color-gold-dark)">
                        {v.price.toLocaleString('sr-RS')} {v.currency}
                      </p>
                    )}

                    {/* Year */}
                    <p className="text-sm text-(--color-text-2)">{v.year}</p>

                    {/* Status */}
                    <span className={`inline-flex text-xs px-2.5 py-1 rounded-full font-medium w-fit ${statusConfig[v.status]?.cls ?? statusConfig.hidden.cls}`}>
                      {statusConfig[v.status]?.label ?? v.status}
                    </span>

                    {/* Actions — edit link + three-dot menu */}
                    <div className="flex items-center justify-end gap-1">
                      <Link
                        href={`/${locale}/admin/vehicles/${v.id}/edit`}
                        className="p-1.5 rounded-lg text-(--color-text-muted) hover:text-(--color-text) hover:bg-(--color-surface-2) transition-colors"
                        title="Uredi"
                      >
                        <Edit2 size={14} />
                      </Link>
                      <button
                        type="button"
                        onClick={(e) => openMenuFor(v.id, e)}
                        className="p-1.5 rounded-lg text-(--color-text-muted) hover:text-(--color-text) hover:bg-(--color-surface-2) transition-colors"
                        aria-label="Više akcija"
                      >
                        <MoreVertical size={14} />
                      </button>

                      {/* Dropdown rendered inline but positioned fixed — immune to overflow-hidden */}
                      {openMenu === v.id && menuAnchor && (
                        <menu
                          style={{ top: menuAnchor.top, right: menuAnchor.right }}
                          className="fixed z-50 m-0 list-none w-52 rounded-2xl border border-(--color-border) bg-white p-0 py-1 shadow-[0_8px_30px_rgba(0,0,0,0.12)]"
                        >
                          {/* Status actions */}
                          <button
                            type="button"
                            onClick={() => openPriceModal(v)}
                            className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-red-700 hover:bg-red-50 transition-colors"
                          >
                            <TrendingDown size={13} className="text-red-600" />
                            Promeni cenu
                          </button>
                          {v.status !== 'sold' && (
                            <button
                              type="button"
                              onClick={() => toggleStatus(v.id, 'sold')}
                              className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-(--color-text-2) hover:text-(--color-text) hover:bg-(--color-surface-2) transition-colors"
                            >
                              <CheckCircle size={13} className="text-blue-500" />
                              Označi kao prodano
                            </button>
                          )}
                          <ToggleVisibilityButton
                            status={v.status}
                            vehicleId={v.id}
                            onToggle={toggleStatus}
                          />

                          {/* Hero actions */}
                          <div className="my-1 border-t border-(--color-border)" />
                          {v.featured ? (
                            <button
                              type="button"
                              onClick={() => removeHero(v.id)}
                              className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-(--accent-dark) hover:bg-(--accent-soft) transition-colors"
                            >
                              <StarOff size={13} className="text-(--accent)" />
                              Ukloni homepage hero
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setHero(v.id)}
                              className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-(--color-text-2) hover:text-(--color-text) hover:bg-(--color-surface-2) transition-colors"
                            >
                              <Star size={13} className="text-(--accent)" />
                              Postavi kao hero
                            </button>
                          )}

                          {/* Showcase (premium selection) actions */}
                          {v.showcase ? (
                            <button
                              type="button"
                              onClick={() => removeFromShowcase(v.id)}
                              className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-blue-700 hover:bg-blue-50 transition-colors"
                            >
                              <LayoutGrid size={13} className="text-blue-500" />
                              Ukloni iz premium selekcije
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => addToShowcase(v.id)}
                              className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-(--color-text-2) hover:text-(--color-text) hover:bg-(--color-surface-2) transition-colors"
                            >
                              <LayoutGrid size={13} className="text-blue-500" />
                              Dodaj u premium selekciju
                            </button>
                          )}

                          {/* Destructive */}
                          <div className="my-1 border-t border-(--color-border)" />
                          <button
                            type="button"
                            onClick={() => { setConfirmDelete(v.id); closeMenu(); }}
                            className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors"
                          >
                            <Trash2 size={13} />
                            Obriši vozilo
                          </button>
                        </menu>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Transparent backdrop — captures outside clicks to close the action menu.
          Rendered below the menu (z-40 < z-50) so menu items remain clickable. */}
      {openMenu !== null && (
        <div
          className="fixed inset-0 z-40"
          aria-hidden="true"
          onClick={closeMenu}
        />
      )}

      {/* Price change modal */}
      {priceModalVehicle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white border border-(--color-border) rounded-3xl p-6 max-w-md w-full shadow-[0_20px_60px_rgba(0,0,0,0.15)]">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-2xl bg-red-50 border border-red-100 flex items-center justify-center shrink-0">
                <TrendingDown size={18} className="text-red-600" />
              </div>
              <div className="min-w-0">
                <h3
                  className="text-base font-black text-(--color-text)"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Promeni cenu
                </h3>
                <p className="text-xs text-(--color-text-muted) truncate">{priceModalVehicle.title}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-(--color-text-2) mb-1.5">
                  Stara cena ({priceModalVehicle.currency})
                </label>
                <input
                  type="number"
                  min={0}
                  value={modalOldPrice}
                  onChange={(e) => setModalOldPrice(e.target.value)}
                  className="w-full rounded-xl border border-(--color-border) bg-white px-3 py-2.5 text-sm text-(--color-text) focus:border-(--accent) focus:outline-none"
                  placeholder="7900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-(--color-text-2) mb-1.5">
                  Nova cena ({priceModalVehicle.currency})
                </label>
                <input
                  type="number"
                  min={0}
                  value={modalNewPrice}
                  onChange={(e) => setModalNewPrice(e.target.value)}
                  className="w-full rounded-xl border border-(--color-border) bg-white px-3 py-2.5 text-sm text-(--color-text) focus:border-(--accent) focus:outline-none"
                  placeholder="7500"
                />
              </div>
            </div>

            {hasPriceChange({
              price: Number(modalNewPrice),
              previousPrice: normalizePreviousPrice(modalOldPrice),
            }) && (
              <div className="mt-4 rounded-2xl border border-(--color-border) bg-(--color-surface-2) px-4 py-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-(--color-text-muted)">
                  Pregled prikaza
                </p>
                <div className="mt-1">
                  <div className="text-xs font-semibold leading-tight text-(--color-text) line-through opacity-75">
                    {formatPrice(Number(modalOldPrice), priceModalVehicle.currency)}
                  </div>
                  <div className="text-lg font-black leading-tight text-red-600">
                    {formatPrice(Number(modalNewPrice), priceModalVehicle.currency)}
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2 mt-6">
              <button
                type="button"
                onClick={() => setPriceModalVehicle(null)}
                disabled={savingPrice}
                className="btn-outline flex-1 px-4 py-2.5 rounded-xl text-sm font-medium"
              >
                Otkaži
              </button>
              {hasPriceChange(priceModalVehicle) && (
                <button
                  type="button"
                  onClick={() => savePriceChange(true)}
                  disabled={savingPrice}
                  className="px-4 py-2.5 rounded-xl border border-(--color-border) bg-(--color-surface-2) text-(--color-text-2) text-sm font-semibold hover:bg-gray-100 transition-colors"
                >
                  Ukloni staru cenu
                </button>
              )}
              <button
                type="button"
                onClick={() => savePriceChange(false)}
                disabled={savingPrice || !Number(modalNewPrice)}
                className="flex-1 px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-bold hover:bg-red-700 transition-colors disabled:opacity-50"
              >
                {savingPrice ? 'Snima se…' : 'Sačuvaj cenu'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete confirm modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white border border-(--color-border) rounded-3xl p-7 max-w-sm w-full shadow-[0_20px_60px_rgba(0,0,0,0.15)]">
            <div className="w-12 h-12 rounded-2xl bg-red-50 border border-red-100 flex items-center justify-center mx-auto mb-4">
              <Trash2 size={20} className="text-red-500" />
            </div>
            <h3
              className="text-lg font-black text-(--color-text) text-center"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Obriši vozilo?
            </h3>
            <p className="text-(--color-text-muted) text-sm text-center mt-2">
              Ova akcija je nepovratna. Vozilo će biti trajno obrisano.
            </p>
            <div className="flex gap-3 mt-6">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="btn-outline flex-1 px-4 py-2.5 rounded-xl text-sm font-medium"
              >
                Otkaži
              </button>
              <button
                type="button"
                onClick={() => deleteVehicle(confirmDelete)}
                className="flex-1 px-4 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-600 text-sm font-semibold hover:bg-red-100 transition-colors"
              >
                Obriši
              </button>
            </div>
          </div>
        </div>
      )}
      </>
      )}
    </div>
  );
}

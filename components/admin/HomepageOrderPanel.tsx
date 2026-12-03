'use client';

import { useMemo, useState } from 'react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  arrayMove,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown,
  ArrowUp,
  Car,
  CheckCircle2,
  GripVertical,
  Home,
  Loader2,
  RotateCcw,
  Save,
  Undo2,
  AlertTriangle,
} from 'lucide-react';
import type { Vehicle } from '@/types/vehicle';
import { formatPrice } from '@/lib/utils';
import {
  HOMEPAGE_VEHICLE_LIMIT,
  computeHomepageOrderRevision,
  sortAllVehiclesForAdminOrder,
} from '@/lib/homepage-order';

interface Props {
  readonly vehicles: Vehicle[];
  readonly onVehiclesUpdated: (vehicles: Vehicle[]) => void;
}

const statusConfig: Record<string, { label: string; cls: string }> = {
  active: { label: 'Aktivan', cls: 'bg-green-50 text-green-700 border border-green-200' },
  sold:   { label: 'Prodat',  cls: 'bg-blue-50 text-blue-700 border border-blue-200' },
  hidden: { label: 'Skriven', cls: 'bg-gray-100 text-gray-500 border border-gray-200' },
  draft:  { label: 'Draft',   cls: 'bg-amber-50 text-amber-700 border border-amber-200' },
};

interface RowProps {
  readonly vehicle: Vehicle;
  readonly index: number;
  readonly total: number;
  readonly homepageSlot: number | null;
  readonly onMoveUp: () => void;
  readonly onMoveDown: () => void;
  readonly onMoveToPosition: (targetIndex: number) => void;
}

function SortableVehicleRow({
  vehicle,
  index,
  total,
  homepageSlot,
  onMoveUp,
  onMoveDown,
  onMoveToPosition,
}: RowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: vehicle.id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const thumb = vehicle.images[0]?.url;
  const st = statusConfig[vehicle.status] ?? statusConfig.active;
  const isOnHomepage = homepageSlot !== null;

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-testid="homepage-order-row"
      data-vehicle-id={vehicle.id}
      data-on-homepage={isOnHomepage ? 'true' : 'false'}
      className={`flex flex-col gap-3 rounded-2xl border p-3 transition sm:flex-row sm:items-center sm:gap-4 sm:p-3.5 ${
        isDragging
          ? 'z-20 border-[var(--accent)] bg-[var(--accent-soft)] shadow-lg opacity-90'
          : isOnHomepage
            ? 'border-[var(--accent-border)] bg-white shadow-xs'
            : 'border-[var(--color-border)] bg-[var(--color-surface)]/80 opacity-85'
      }`}
    >
      {/* Left: Drag handle + position + thumbnail + vehicle info */}
      <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3.5">
        <button
          type="button"
          aria-label={`Prevuci ${vehicle.title} za promenu redosleda`}
          className="flex h-10 w-9 shrink-0 cursor-grab touch-none items-center justify-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-2)] text-[var(--color-text-muted)] transition hover:border-[var(--accent-border)] hover:text-[var(--accent-dark)] active:cursor-grabbing"
          {...listeners}
          {...attributes}
        >
          <GripVertical size={16} />
        </button>

        {/* Position number */}
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-black ${
            isOnHomepage
              ? 'bg-[var(--accent)] text-white shadow-xs'
              : 'bg-[var(--color-surface-2)] text-[var(--color-text-muted)]'
          }`}
          style={{ fontFamily: 'var(--font-display)' }}
          title={isOnHomepage ? `Pozicija #${homepageSlot} na početnoj` : `Pozicija #${index + 1} u listi`}
        >
          #{index + 1}
        </div>

        {/* Thumbnail */}
        <div className="h-12 w-16 shrink-0 overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-2)] sm:h-14 sm:w-20">
          {thumb ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={thumb}
              alt={vehicle.title}
              className="h-full w-full object-cover"
              loading="lazy"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[var(--color-text-muted)]">
              <Car size={18} />
            </div>
          )}
        </div>

        {/* Details */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p
              className="truncate text-sm font-bold text-[var(--color-text)]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {vehicle.title}
            </p>
            <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold ${st.cls}`}>
              {st.label}
            </span>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--color-text-muted)]">
            <span>{vehicle.year}. god.</span>
            <span className="font-bold text-[var(--accent-dark)]">
              {formatPrice(vehicle.price, vehicle.currency)}
            </span>
            {isOnHomepage ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-dark)]">
                <Home size={10} />
                Na početnoj (#{homepageSlot})
              </span>
            ) : vehicle.status !== 'active' ? (
              <span className="text-[11px] text-[var(--color-text-muted)]">
                Neaktivan (preskače se na početnoj)
              </span>
            ) : (
              <span className="text-[11px] text-[var(--color-text-muted)]">
                Van prvih {HOMEPAGE_VEHICLE_LIMIT}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Right: Accessible non-DnD position controls */}
      <div className="flex shrink-0 items-center justify-end gap-1.5 border-t border-[var(--color-border)] pt-2.5 sm:border-t-0 sm:pt-0">
        <label className="sr-only" htmlFor={`pos-select-${vehicle.id}`}>
          Pozicija za {vehicle.title}
        </label>
        <select
          id={`pos-select-${vehicle.id}`}
          value={index + 1}
          onChange={(e) => onMoveToPosition(Number(e.target.value) - 1)}
          aria-label={`Postavi poziciju za ${vehicle.title}`}
          className="input-premium h-9 rounded-xl px-2 text-xs font-semibold"
        >
          {Array.from({ length: total }, (_, i) => (
            <option key={i + 1} value={i + 1}>
              Poz. {i + 1}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={onMoveUp}
          disabled={index === 0}
          aria-label={`Pomeri ${vehicle.title} naviše`}
          title="Pomeri naviše"
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--color-border)] bg-white text-[var(--color-text-2)] transition hover:border-[var(--accent-border)] hover:text-[var(--accent-dark)] disabled:cursor-not-allowed disabled:opacity-35"
        >
          <ArrowUp size={15} />
        </button>

        <button
          type="button"
          onClick={onMoveDown}
          disabled={index === total - 1}
          aria-label={`Pomeri ${vehicle.title} naniže`}
          title="Pomeri naniže"
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--color-border)] bg-white text-[var(--color-text-2)] transition hover:border-[var(--accent-border)] hover:text-[var(--accent-dark)] disabled:cursor-not-allowed disabled:opacity-35"
        >
          <ArrowDown size={15} />
        </button>
      </div>
    </div>
  );
}

export default function HomepageOrderPanel({ vehicles, onVehiclesUpdated }: Props) {
  const initialOrdered = useMemo(() => sortAllVehiclesForAdminOrder(vehicles), [vehicles]);
  const [savedIds, setSavedIds] = useState<string[]>(() => initialOrdered.map((v) => v.id));
  const [orderedIds, setOrderedIds] = useState<string[]>(() => initialOrdered.map((v) => v.id));
  const [revision, setRevision] = useState<string>(() => computeHomepageOrderRevision(initialOrdered));
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const vehicleById = useMemo(() => {
    const map = new Map<string, Vehicle>();
    for (const v of vehicles) map.set(v.id, v);
    return map;
  }, [vehicles]);

  // Keep orderedIds in sync if vehicles were added/deleted in the other tab
  const effectiveOrderedVehicles = useMemo(() => {
    const list: Vehicle[] = [];
    const seen = new Set<string>();
    for (const id of orderedIds) {
      const v = vehicleById.get(id);
      if (v && !seen.has(id)) {
        seen.add(id);
        list.push(v);
      }
    }
    for (const v of initialOrdered) {
      if (!seen.has(v.id)) {
        seen.add(v.id);
        list.push(v);
      }
    }
    return list;
  }, [orderedIds, vehicleById, initialOrdered]);

  const hasUnsavedChanges = useMemo(() => {
    const current = effectiveOrderedVehicles.map((v) => v.id);
    if (current.length !== savedIds.length) return true;
    return current.some((id, idx) => id !== savedIds[idx]);
  }, [effectiveOrderedVehicles, savedIds]);

  const hasManualOrderSaved = useMemo(
    () => vehicles.some((v) => typeof v.homepageSortOrder === 'number' && v.homepageSortOrder > 0),
    [vehicles],
  );

  // Compute which active vehicles occupy homepage slots 1..12
  const homepageSlotById = useMemo(() => {
    const map = new Map<string, number>();
    let slot = 0;
    for (const v of effectiveOrderedVehicles) {
      if (v.status === 'active' && slot < HOMEPAGE_VEHICLE_LIMIT) {
        slot += 1;
        map.set(v.id, slot);
      }
    }
    return map;
  }, [effectiveOrderedVehicles]);

  const activeCount = useMemo(
    () => effectiveOrderedVehicles.filter((v) => v.status === 'active').length,
    [effectiveOrderedVehicles],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const ids = effectiveOrderedVehicles.map((v) => v.id);
    const oldIndex = ids.indexOf(String(active.id));
    const newIndex = ids.indexOf(String(over.id));
    if (oldIndex === -1 || newIndex === -1) return;
    setOrderedIds(arrayMove(ids, oldIndex, newIndex));
    setFeedback(null);
  };

  const moveItem = (fromIndex: number, toIndex: number) => {
    const ids = effectiveOrderedVehicles.map((v) => v.id);
    if (toIndex < 0 || toIndex >= ids.length || fromIndex === toIndex) return;
    setOrderedIds(arrayMove(ids, fromIndex, toIndex));
    setFeedback(null);
  };

  const handleCancel = () => {
    setOrderedIds(savedIds);
    setFeedback(null);
  };

  const handleReloadFromServer = async () => {
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/vehicles/homepage-order', { cache: 'no-store' });
      const data = (await res.json()) as {
        success?: boolean;
        vehicles?: Vehicle[];
        revision?: string;
        error?: string;
      };
      if (!res.ok || !data.success || !data.vehicles) {
        setFeedback({ type: 'error', message: data.error || 'Greška pri osvežavanju redosleda.' });
        return;
      }
      const ids = data.vehicles.map((v) => v.id);
      setSavedIds(ids);
      setOrderedIds(ids);
      if (data.revision) setRevision(data.revision);
      onVehiclesUpdated(data.vehicles);
      setFeedback({ type: 'success', message: 'Lista je osvežena sa najnovijim redosledom iz baze.' });
    } catch {
      setFeedback({ type: 'error', message: 'Mrežna greška pri osvežavanju liste.' });
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const payloadIds = effectiveOrderedVehicles.map((v) => v.id);
      const res = await fetch('/api/admin/vehicles/homepage-order', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderedVehicleIds: payloadIds, revision }),
      });
      const data = (await res.json()) as {
        success?: boolean;
        vehicles?: Vehicle[];
        revision?: string;
        error?: string;
      };

      if (!res.ok || !data.success || !data.vehicles) {
        setFeedback({
          type: 'error',
          message: data.error || 'Čuvanje redosleda nije uspelo.',
        });
        return;
      }

      const nextIds = data.vehicles.map((v) => v.id);
      setSavedIds(nextIds);
      setOrderedIds(nextIds);
      if (data.revision) setRevision(data.revision);
      onVehiclesUpdated(data.vehicles);
      setFeedback({
        type: 'success',
        message: 'Redosled automobila na početnoj stranici je uspešno sačuvan.',
      });
    } catch {
      setFeedback({ type: 'error', message: 'Mrežna greška pri čuvanju redosleda.' });
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setResetting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/vehicles/homepage-order', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reset: true, revision }),
      });
      const data = (await res.json()) as {
        success?: boolean;
        vehicles?: Vehicle[];
        revision?: string;
        error?: string;
      };
      if (!res.ok || !data.success || !data.vehicles) {
        setFeedback({
          type: 'error',
          message: data.error || 'Vraćanje podrazumevanog redosleda nije uspelo.',
        });
        return;
      }
      const nextIds = data.vehicles.map((v) => v.id);
      setSavedIds(nextIds);
      setOrderedIds(nextIds);
      if (data.revision) setRevision(data.revision);
      onVehiclesUpdated(data.vehicles);
      setFeedback({
        type: 'success',
        message: 'Podrazumevani redosled je uspešno vraćen.',
      });
    } catch {
      setFeedback({ type: 'error', message: 'Mrežna greška pri resetovanju redosleda.' });
    } finally {
      setResetting(false);
    }
  };

  return (
    <section
      data-testid="homepage-order-panel"
      className="space-y-4 rounded-3xl border border-[var(--color-border)] bg-white p-4 shadow-sm sm:p-6"
    >
      {/* Header + Actions */}
      <div className="flex flex-col gap-4 border-b border-[var(--color-border)] pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent-dark)]">
            <Home size={12} />
            Sekcija „Polovni automobili“ (maks. {HOMEPAGE_VEHICLE_LIMIT} aktivnih)
          </div>
          <h2
            className="mt-2 text-xl font-black text-[var(--color-text)] sm:text-2xl"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Redosled automobila na početnoj stranici
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--color-text-muted)] sm:text-sm">
            Prevucite automobile ili koristite strelice i izbor pozicije. Prvih{' '}
            <strong className="text-[var(--color-text)]">
              {Math.min(activeCount, HOMEPAGE_VEHICLE_LIMIT)}
            </strong>{' '}
            aktivnih automobila iz ove liste prikazuje se na početnoj stranici (neaktivna i prodata
            vozila se automatski preskaču). Sekcija „Izdvojena ponuda“ ostaje nezavisna.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="homepage-order-save"
            onClick={handleSave}
            disabled={saving || resetting || !hasUnsavedChanges}
            className="btn-gold inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 text-xs sm:text-sm disabled:cursor-not-allowed disabled:opacity-45"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            Sačuvaj redosled
          </button>

          <button
            type="button"
            data-testid="homepage-order-cancel"
            onClick={handleCancel}
            disabled={saving || resetting || !hasUnsavedChanges}
            className="btn-outline inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs sm:text-sm disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Undo2 size={14} />
            Otkaži izmene
          </button>

          <button
            type="button"
            data-testid="homepage-order-reset"
            onClick={handleReset}
            disabled={saving || resetting || (!hasManualOrderSaved && !hasUnsavedChanges)}
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-2)] px-3.5 text-xs font-semibold text-[var(--color-text-2)] transition hover:border-[var(--accent-border)] hover:text-[var(--color-text)] disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm"
          >
            {resetting ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />}
            Vrati podrazumevani redosled
          </button>
        </div>
      </div>

      {/* Unsaved indicator & feedback banner */}
      {hasUnsavedChanges && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800">
          <span>Imate nesačuvane izmene redosleda. Kliknite „Sačuvaj redosled“ da bi se prikazale na sajtu.</span>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          data-testid="homepage-order-feedback"
          className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-semibold ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {feedback.type === 'success' ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
            {feedback.message}
          </span>
          {feedback.type === 'error' && (
            <button
              type="button"
              onClick={handleReloadFromServer}
              className="rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[11px] font-bold text-red-700 hover:bg-red-50"
            >
              Osveži listu
            </button>
          )}
        </div>
      )}

      {/* Sortable list */}
      {effectiveOrderedVehicles.length === 0 ? (
        <p className="py-10 text-center text-sm text-[var(--color-text-muted)]">
          Nema vozila u inventaru.
        </p>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={effectiveOrderedVehicles.map((v) => v.id)}
            strategy={verticalListSortingStrategy}
          >
            <div className="space-y-2.5">
              {effectiveOrderedVehicles.map((vehicle, index) => (
                <SortableVehicleRow
                  key={vehicle.id}
                  vehicle={vehicle}
                  index={index}
                  total={effectiveOrderedVehicles.length}
                  homepageSlot={homepageSlotById.get(vehicle.id) ?? null}
                  onMoveUp={() => moveItem(index, index - 1)}
                  onMoveDown={() => moveItem(index, index + 1)}
                  onMoveToPosition={(targetIdx) => moveItem(index, targetIdx)}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}
    </section>
  );
}

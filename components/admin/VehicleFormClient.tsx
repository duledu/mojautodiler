'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  AlertCircle, ArrowLeft, CheckCircle, Film, Image as ImageIcon,
  Info, LayoutGrid, Plus, Save, Settings2, Share2, Shield, Sparkles, Star, Tag, TrendingDown, Upload, Video, X,
} from 'lucide-react';
import { Dealer, Vehicle, FuelType, TransmissionType, DrivetrainType, BodyType, VehicleStatus, VehicleCondition, Currency, VatMode } from '@/types/vehicle';
import EquipmentPicker from '@/components/admin/EquipmentPicker';
import EquipmentPastePanel, { type EquipmentPasteResultState } from '@/components/admin/EquipmentPastePanel';
import {
  mergeRecognizedEquipment,
  parsePastedEquipment,
  type EquipmentCatalogItem,
} from '@/lib/equipment-parser';
import { EQUIPMENT_PRESETS, SAFETY_PRESETS, CONDITION_PRESETS } from '@/data/equipment-presets';
import SortableImageGrid from '@/components/admin/SortableImageGrid';
import VideoUploadList from '@/components/admin/VideoUploadList';
import type { ImageSlot, VideoSlot } from '@/components/admin/media-types';
import { stripInternalVehicleTags } from '@/lib/homepage-order';
import { formatPrice } from '@/lib/utils';
import { hasPriceChange, normalizePreviousPrice } from '@/lib/vehicle-pricing';

// Mirrors lib/r2.ts MAX_VIDEO_TOTAL_BYTES — kept local so this client component
// never imports lib/r2 (which pulls in server-only AWS SDK packages).
const MAX_VIDEO_TOTAL_BYTES = 30 * 1024 * 1024;

// Dynamically imported — html-to-image and qrcode are browser-only
const SocialCreativeGenerator = dynamic(
  () => import('@/components/admin/SocialCreativeGenerator'),
  { ssr: false },
);
const MarketingImageGenerator = dynamic(
  () => import('@/components/admin/MarketingImageGenerator'),
  { ssr: false },
);

// Browser password-manager extensions (e.g. LastPass, Bitwarden) inject
// fdprocessedid on interactive elements after hydration. These thin wrappers
// suppress the resulting React warning without changing any behaviour.
function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input suppressHydrationWarning {...props} />;
}
function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select suppressHydrationWarning {...props} />;
}
function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea suppressHydrationWarning {...props} />;
}

type FormData = Partial<Vehicle> & {
  equipmentInput?: string;
  safetyInput?: string;
  featuresInput?: string;
  tagsInput?: string;
};

// ImageSlot is imported from media-types.ts (shared with SortableImageGrid)

interface Props {
  mode: 'new' | 'edit';
  vehicle?: Vehicle;
  dealers?: Dealer[];
}

const tabs = [
  { id: 'basic', label: 'Osnovno', icon: Info },
  { id: 'specs', label: 'Specifikacije', icon: Settings2 },
  { id: 'equipment', label: 'Oprema', icon: Star },
  { id: 'media', label: 'Mediji', icon: ImageIcon },
  { id: 'seo', label: 'SEO & Status', icon: Tag },
];

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--color-text-muted)]">
        {label}{required && <span className="ml-1 text-red-500">*</span>}
      </label>
      {children}
    </div>
  );
}

const inputCls = "input-premium w-full rounded-2xl px-3 py-3 text-sm";
const selectCls = inputCls + " cursor-pointer appearance-none";

function TagInput({ label, tags, onChange }: { label: string; tags: string[]; onChange: (t: string[]) => void }) {
  const [val, setVal] = useState('');
  const add = () => {
    if (val.trim() && !tags.includes(val.trim())) {
      onChange([...tags, val.trim()]);
      setVal('');
    }
  };
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Input
          className={inputCls + ' flex-1'}
          value={val}
          onChange={e => setVal(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), add())}
          placeholder={`Dodaj ${label.toLowerCase()}...`}
        />
        <button type="button" onClick={add} suppressHydrationWarning className="rounded-2xl border border-[var(--color-border)] bg-white px-3 py-2.5 text-[var(--color-text-muted)] transition hover:border-[var(--accent-border)] hover:text-[var(--accent-dark)]">
          <Plus className="w-4 h-4" />
        </button>
      </div>
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {tags.map(t => (
            <span key={t} className="flex items-center gap-1.5 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-bold text-[var(--accent-dark)]">
              {t}
              <button type="button" onClick={() => onChange(tags.filter(x => x !== t))} className="text-[var(--color-text-placeholder)] transition hover:text-red-500">
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export default function VehicleFormClient({ mode, vehicle, dealers = [] }: Props) {
  const pathname = usePathname();
  const locale = pathname.split('/')[1] || 'sr';
  const [activeTab, setActiveTab] = useState('basic');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [showCreative,   setShowCreative]   = useState(false);
  const [showMarketing,  setShowMarketing]  = useState(false);
  const [equipmentPasteText, setEquipmentPasteText] = useState('');
  const [equipmentPasteResult, setEquipmentPasteResult] = useState<EquipmentPasteResultState | null>(null);
  // Existing images initialised as already-uploaded slots (no blob, no spinner)
  const [imageSlots, setImageSlots] = useState<ImageSlot[]>(() =>
    (vehicle?.images ?? []).map((img, i) => ({
      id: `existing-${i}`,
      previewUrl: img.url,
      uploadedUrl: img.url,
      uploading: false,
    }))
  );
  // Existing uploaded videos initialised the same way — no blob, no spinner
  const [videoSlots, setVideoSlots] = useState<VideoSlot[]>(() =>
    (vehicle?.videos ?? []).map((v, i) => ({
      id: `existing-video-${i}`,
      filename: v.url.split('/').pop() || `video-${i + 1}.mp4`,
      sizeBytes: v.sizeBytes ?? 0,
      previewUrl: v.url,
      uploadedUrl: v.url,
      r2Key: v.r2Key,
      mimeType: v.mimeType,
      uploading: false,
    }))
  );
  const [videoEmbedInput, setVideoEmbedInput] = useState<string>(vehicle?.videoUrl ?? '');
  const [form, setForm] = useState<FormData>({
    title: '',
    brand: '',
    model: '',
    generation: '',
    year: new Date().getFullYear(),
    mileage: 0,
    price: 0,
    previousPrice: null,
    currency: 'EUR',
    vatMode: 'NONE',
    fuelType: 'benzin',
    transmission: 'manuelni',
    drivetrain: 'prednji',
    bodyType: 'limuzina',
    engineSize: undefined,
    horsepower: undefined,
    kilowatts: undefined,
    doors: 4,
    seats: 5,
    color: '',
    interiorColor: '',
    registration: '',
    origin: '',
    condition: 'polovno' as VehicleCondition,
    description: '',
    equipment: [],
    safetyFeatures: [],
    features: [],
    images: [],
    videos: [],
    status: 'draft' as VehicleStatus,
    dealerNotes: '',
    seoSlug: '',
    featured: false,
    showcase: false,
    onSale: false,
    soldBadge: false,
    dealerId: '',
    contactPhone: '',
    contactViber: '',
    contactName: '',
    ...vehicle,
    tags: stripInternalVehicleTags(vehicle?.tags),
    carVerticalVinMode: vehicle?.carVerticalVinMode ?? 'NO_VIN',
  });
  const [priceChangeEnabled, setPriceChangeEnabled] = useState<boolean>(
    Boolean(normalizePreviousPrice(vehicle?.previousPrice)),
  );
  const selectedDealer = dealers.find((dealer) => dealer.id === form.dealerId) ?? vehicle?.dealer;

  const set = (key: keyof FormData) => (val: unknown) => setForm(f => ({ ...f, [key]: val }));

  const handleRecognizeEquipment = () => {
    const parsed = parsePastedEquipment(equipmentPasteText);
    const merged = mergeRecognizedEquipment(
      {
        equipment: form.equipment || [],
        safetyFeatures: form.safetyFeatures || [],
        features: form.features || [],
      },
      parsed.matched,
    );

    setForm((current) => ({
      ...current,
      equipment: merged.equipment,
      safetyFeatures: merged.safetyFeatures,
      features: merged.features,
    }));

    setEquipmentPasteResult({
      newlyAdded: merged.newlyAdded,
      alreadySelected: merged.alreadySelected,
      ambiguous: parsed.ambiguous,
      unrecognized: parsed.unrecognized,
    });
  };

  const handleToggleCatalogItem = (item: EquipmentCatalogItem) => {
    setForm((current) => {
      const list = current[item.group] || [];
      const nextList = list.includes(item.label)
        ? list.filter((entry) => entry !== item.label)
        : [...list, item.label];
      return {
        ...current,
        [item.group]: nextList,
      };
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveError('');

    // carVertical VIN check validation: if "Ima VIN" is selected, require exactly 17 valid characters
    if (form.carVerticalVinMode === 'WITH_VIN') {
      const normalized = (form.vin || '').trim().toUpperCase();
      const isoPattern = /^[A-HJ-NPR-Z0-9]{17}$/;
      const repeatedPattern = /^([A-HJ-NPR-Z0-9])\1{16}$/;
      const placeholders = ['XXXXXXXX', 'PLACEHOLDER', 'TESTVIN', 'SAMPLEVIN'];
      const hasPlaceholder = placeholders.some((p) => normalized.includes(p));

      if (!normalized || normalized.length !== 17 || !isoPattern.test(normalized) || repeatedPattern.test(normalized) || hasPlaceholder) {
        setSaveError('Izabrana je opcija "Ima VIN", ali uneti VIN broj nije validan (mora sadržati tačno 17 validnih karaktera).');
        setSaving(false);
        setActiveTab('specs'); // Switch to specs tab so admin immediately sees the VIN field
        return;
      }
    }

    try {
      // Build the ordered list of persisted image slots
      const uploadedSlots = imageSlots.filter((s) => s.uploadedUrl && !s.uploading);
      const imageUrls = uploadedSlots.map((s) => s.uploadedUrl as string);
      // r2Key map: url → key (only for R2-uploaded images — pre-existing images have no key)
      const imageKeys: Record<string, string> = {};
      for (const s of uploadedSlots) {
        if (s.r2Key && s.uploadedUrl) imageKeys[s.uploadedUrl] = s.r2Key;
      }

      // Build the list of persisted uploaded-video slots (mirrors images above)
      const uploadedVideoSlots = videoSlots.filter((s) => s.uploadedUrl && !s.uploading && !s.error);
      const videos = uploadedVideoSlots.map((s) => ({
        url:        s.uploadedUrl as string,
        r2Key:      s.r2Key,
        mimeType:   s.mimeType,
        sizeBytes:  s.sizeBytes,
      }));

      console.log('[SAVE] final imageUrls before PUT:', imageUrls);

      const { dealer: _dealer, ...formPayload } = form;
      void _dealer;
      const payload = {
        ...formPayload,
        previousPrice: priceChangeEnabled ? normalizePreviousPrice(form.previousPrice) : null,
        images: imageUrls,
        imageKeys,          // consumed by the API to upsert VehicleMedia records
        videos,             // uploaded MP4s — consumed by the API to sync VehicleMedia (type='video')
        videoUrl: videoEmbedInput.trim() || null,
        slug: form.seoSlug?.trim() || undefined,
      };

      const res = mode === 'edit' && vehicle?.id
        ? await fetch(`/api/admin/vehicles/${vehicle.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        : await fetch('/api/admin/vehicles', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const msg = (data as { error?: string }).error || `Greška ${res.status}`;
        setSaveError(msg);
        return;
      }

      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Mrežna greška pri snimanju';
      setSaveError(msg);
    } finally {
      setSaving(false);
    }
  };

/**
   * Removes an image slot from the gallery.
   * If the slot has an R2 key and the vehicle already exists in the DB, the
   * file is deleted from R2 and the VehicleMedia record is removed immediately.
   * For new vehicles (no vehicle.id yet) orphaned R2 files are acceptable; they
   * live under a tmp-xxx prefix and can be cleaned up by a scheduled job later.
   */
  const handleDeleteSlot = async (slot: ImageSlot) => {
    // Release the blob preview URL if still allocated
    if (slot.previewUrl.startsWith('blob:')) URL.revokeObjectURL(slot.previewUrl);

    // If we have both a key AND an existing vehicle ID, delete from R2 + DB now.
    if (slot.r2Key && vehicle?.id && slot.uploadedUrl) {
      try {
        const res = await fetch(`/api/admin/vehicles/${vehicle.id}/media`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: slot.uploadedUrl, r2Key: slot.r2Key }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({})) as { error?: string };
          console.error('[DELETE MEDIA] server error:', data.error ?? res.status);
        }
      } catch (err) {
        console.error('[DELETE MEDIA] network error:', err);
        // Don't block the UI — the slot is removed from local state regardless.
        // The next vehicle save will also clean up orphaned VehicleMedia records.
      }
    }

    setImageSlots(prev => prev.filter(s => s.id !== slot.id));
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    // Reset input so the same file can be re-selected after an error
    e.target.value = '';
    if (files.length === 0) return;

    for (const file of files) {
      const slotId = crypto.randomUUID();
      const blobUrl = URL.createObjectURL(file);

      // Show preview immediately with loading spinner
      setImageSlots(prev => [...prev, { id: slotId, previewUrl: blobUrl, uploading: true }]);

      try {
        // ── Step 1: get presigned PUT URL ──────────────────────────────────
        console.log(`[UPLOAD] presign start — file="${file.name}" type=${file.type} size=${file.size}`);

        const presignRes = await fetch('/api/admin/upload/presign', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filename:    file.name,
            contentType: file.type,
            size:        file.size,
            vehicleId:   vehicle?.id ?? null,
          }),
        });

        if (!presignRes.ok) {
          const data = await presignRes.json().catch(() => ({})) as { error?: string };
          const msg = data.error ?? `Presign HTTP ${presignRes.status}`;
          console.error('[UPLOAD] presign failed —', msg, data);
          throw new Error(msg);
        }

        const { uploadUrl, publicUrl, key } = (await presignRes.json()) as {
          uploadUrl: string;
          publicUrl: string;
          key: string;
        };

        console.log(`[UPLOAD] presign OK — publicUrl=${publicUrl}`);

        // ── Step 2: PUT file directly to R2 ───────────────────────────────
        console.log(`[UPLOAD] R2 PUT start — url starts with ${uploadUrl.slice(0, 60)}…`);

        let putRes: Response;
        try {
          putRes = await fetch(uploadUrl, {
            method: 'PUT',
            body: file,
            headers: { 'Content-Type': file.type },
          });
        } catch (fetchErr) {
          // fetch() throws (does not return a Response) on network errors and CORS blocks
          const raw = fetchErr instanceof Error ? fetchErr.message : String(fetchErr);
          const isCors =
            raw.toLowerCase().includes('failed to fetch') ||
            raw.toLowerCase().includes('networkerror');
          console.error('[UPLOAD] R2 PUT threw —', raw);
          throw new Error(
            isCors
              ? 'R2 CORS error: go to Cloudflare R2 → bucket → Settings → CORS and add ' +
                'AllowedOrigins: ["http://localhost:3000"], AllowedMethods: ["PUT"], ' +
                'AllowedHeaders: ["content-type"]'
              : `R2 network error: ${raw}`,
          );
        }

        if (!putRes.ok) {
          // Read the XML error body R2 returns for 4xx/5xx
          let detail = '';
          try {
            const text = await putRes.text();
            const codeMatch  = text.match(/<Code>(.+?)<\/Code>/);
            const msgMatch   = text.match(/<Message>(.+?)<\/Message>/);
            detail = codeMatch
              ? ` — ${codeMatch[1]}${msgMatch ? ': ' + msgMatch[1] : ''}`
              : text.slice(0, 200);
            console.error('[UPLOAD] R2 PUT error body —', text.slice(0, 400));
          } catch { /* ignore body read error */ }
          throw new Error(`R2 upload failed (HTTP ${putRes.status}${detail})`);
        }

        console.log('[UPLOAD] R2 PUT success');

        // ── Step 3: persist the public URL + R2 key ───────────────────────
        URL.revokeObjectURL(blobUrl);
        setImageSlots(prev =>
          prev.map(s =>
            s.id === slotId
              ? { id: slotId, previewUrl: publicUrl, uploadedUrl: publicUrl, r2Key: key, uploading: false }
              : s,
          ),
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Upload failed';
        console.error('[UPLOAD] slot error —', msg);
        setImageSlots(prev =>
          prev.map(s =>
            s.id === slotId ? { ...s, uploading: false, error: msg } : s,
          ),
        );
      }
    }
  };

  /**
   * Removes an uploaded-video slot. Mirrors handleDeleteSlot — same generic
   * media-delete endpoint handles both images and videos.
   */
  const handleDeleteVideoSlot = async (slot: VideoSlot) => {
    if (slot.previewUrl.startsWith('blob:')) URL.revokeObjectURL(slot.previewUrl);

    if (slot.r2Key && vehicle?.id && slot.uploadedUrl) {
      try {
        const res = await fetch(`/api/admin/vehicles/${vehicle.id}/media`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: slot.uploadedUrl, r2Key: slot.r2Key }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({})) as { error?: string };
          console.error('[DELETE MEDIA] server error:', data.error ?? res.status);
        }
      } catch (err) {
        console.error('[DELETE MEDIA] network error:', err);
      }
    }

    setVideoSlots(prev => prev.filter(s => s.id !== slot.id));
  };

  const handleVideoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    // Running total of bytes already committed (existing + accepted-this-batch),
    // so a multi-file selection can't slip past the cap via stale closure state.
    let committedBytes = videoSlots
      .filter(s => !s.error)
      .reduce((sum, s) => sum + s.sizeBytes, 0);

    for (const file of files) {
      // ── Client-side guardrails (server re-validates authoritatively) ──────
      if (file.type !== 'video/mp4') {
        setVideoSlots(prev => [
          ...prev,
          {
            id: crypto.randomUUID(),
            filename: file.name,
            sizeBytes: file.size,
            previewUrl: '',
            uploading: false,
            error: 'Dozvoljen je samo MP4 format za video.',
          },
        ]);
        continue;
      }

      if (committedBytes + file.size > MAX_VIDEO_TOTAL_BYTES) {
        const remainingMb = Math.max(0, (MAX_VIDEO_TOTAL_BYTES - committedBytes) / 1024 / 1024).toFixed(1);
        setVideoSlots(prev => [
          ...prev,
          {
            id: crypto.randomUUID(),
            filename: file.name,
            sizeBytes: file.size,
            previewUrl: '',
            uploading: false,
            error: `Prelazi preostali prostor za video (${remainingMb} MB od ukupno 30 MB po vozilu).`,
          },
        ]);
        continue;
      }
      committedBytes += file.size;

      const slotId = crypto.randomUUID();
      const blobUrl = URL.createObjectURL(file);

      setVideoSlots(prev => [
        ...prev,
        { id: slotId, filename: file.name, sizeBytes: file.size, previewUrl: blobUrl, uploading: true },
      ]);

      try {
        // ── Step 1: get presigned PUT URL ──────────────────────────────────
        console.log(`[VIDEO UPLOAD] presign start — file="${file.name}" type=${file.type} size=${file.size}`);

        const presignRes = await fetch('/api/admin/upload/presign', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filename:    file.name,
            contentType: file.type,
            size:        file.size,
            vehicleId:   vehicle?.id ?? null,
            kind:        'video',
          }),
        });

        if (!presignRes.ok) {
          const data = await presignRes.json().catch(() => ({})) as { error?: string };
          const msg = data.error ?? `Presign HTTP ${presignRes.status}`;
          console.error('[VIDEO UPLOAD] presign failed —', msg, data);
          throw new Error(msg);
        }

        const { uploadUrl, publicUrl, key } = (await presignRes.json()) as {
          uploadUrl: string;
          publicUrl: string;
          key: string;
        };

        console.log(`[VIDEO UPLOAD] presign OK — publicUrl=${publicUrl}`);

        // ── Step 2: PUT file directly to R2 ───────────────────────────────
        let putRes: Response;
        try {
          putRes = await fetch(uploadUrl, {
            method: 'PUT',
            body: file,
            headers: { 'Content-Type': file.type },
          });
        } catch (fetchErr) {
          const raw = fetchErr instanceof Error ? fetchErr.message : String(fetchErr);
          const isCors =
            raw.toLowerCase().includes('failed to fetch') ||
            raw.toLowerCase().includes('networkerror');
          console.error('[VIDEO UPLOAD] R2 PUT threw —', raw);
          throw new Error(
            isCors
              ? 'R2 CORS error: go to Cloudflare R2 → bucket → Settings → CORS and add ' +
                'AllowedOrigins: ["http://localhost:3000"], AllowedMethods: ["PUT"], ' +
                'AllowedHeaders: ["content-type"]'
              : `R2 network error: ${raw}`,
          );
        }

        if (!putRes.ok) {
          let detail = '';
          try {
            const text = await putRes.text();
            const codeMatch = text.match(/<Code>(.+?)<\/Code>/);
            const msgMatch  = text.match(/<Message>(.+?)<\/Message>/);
            detail = codeMatch
              ? ` — ${codeMatch[1]}${msgMatch ? ': ' + msgMatch[1] : ''}`
              : text.slice(0, 200);
            console.error('[VIDEO UPLOAD] R2 PUT error body —', text.slice(0, 400));
          } catch { /* ignore body read error */ }
          throw new Error(`R2 upload failed (HTTP ${putRes.status}${detail})`);
        }

        console.log('[VIDEO UPLOAD] R2 PUT success');

        // ── Step 3: persist the public URL + R2 key ───────────────────────
        URL.revokeObjectURL(blobUrl);
        setVideoSlots(prev =>
          prev.map(s =>
            s.id === slotId
              ? {
                  ...s,
                  previewUrl: publicUrl,
                  uploadedUrl: publicUrl,
                  r2Key: key,
                  mimeType: file.type,
                  uploading: false,
                }
              : s,
          ),
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Upload failed';
        console.error('[VIDEO UPLOAD] slot error —', msg);
        setVideoSlots(prev =>
          prev.map(s =>
            s.id === slotId ? { ...s, uploading: false, error: msg } : s,
          ),
        );
      }
    }
  };

  // Remaining-space readout shown next to the "Upload MP4" button
  const usedVideoBytes = videoSlots
    .filter(s => s.uploadedUrl && !s.uploading && !s.error)
    .reduce((sum, s) => sum + s.sizeBytes, 0);
  const remainingVideoMb = Math.max(0, (MAX_VIDEO_TOTAL_BYTES - usedVideoBytes) / 1024 / 1024);
  const usedVideoMb = usedVideoBytes / 1024 / 1024;

  return (
    <div className="max-w-5xl space-y-5 p-3 min-[390px]:space-y-6 min-[390px]:p-4 sm:p-6 lg:p-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Link href={`/${locale}/admin/vehicles`} className="rounded-xl border border-[var(--color-border)] bg-white p-2 text-[var(--color-text-muted)] transition hover:border-[var(--accent-border)] hover:text-[var(--accent-dark)]">
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--accent-dark)]">Inventar vozila</p>
            <h1 className="mt-1 text-2xl font-black text-[var(--color-text)]" style={{ fontFamily: 'var(--font-display)' }}>
              {mode === 'new' ? 'Novo vozilo' : 'Uredi vozilo'}
            </h1>
            <p className="mt-1 text-sm text-[var(--color-text-muted)]">{form.title || 'Bez naziva'}</p>
          </div>
        </div>
        <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:items-end">
          <div className="flex gap-2">
            {mode === 'edit' && vehicle?.id && (
              <>
                {/* AI Marketing Image Generator */}
                <button
                  type="button"
                  onClick={() => setShowMarketing(true)}
                  suppressHydrationWarning
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-(--accent-border) bg-(--accent-soft) px-4 text-sm font-bold text-(--accent-dark) transition hover:bg-(--accent-soft)/80"
                  title="AI Marketing Image Generator"
                >
                  <Sparkles className="w-4 h-4" />
                  <span className="hidden sm:inline">AI Marketing</span>
                </button>
                {/* Social Media Creative */}
                <button
                  type="button"
                  onClick={() => setShowCreative(true)}
                  suppressHydrationWarning
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-(--color-border) bg-white px-4 text-sm font-bold text-(--color-text-muted) transition hover:border-(--accent-border) hover:text-(--accent-dark)"
                  title="Generiši Social Media kreativni"
                >
                  <Share2 className="w-4 h-4" />
                  <span className="hidden sm:inline">Social Media</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || imageSlots.some(s => s.uploading)}
              suppressHydrationWarning
              className={`inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold transition disabled:opacity-60 sm:flex-none sm:w-auto ${
                saved
                  ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                  : saveError
                    ? 'border border-red-200 bg-red-50 text-red-700'
                    : 'btn-gold'
              }`}
            >
              {saving ? (
                <><span className="h-4 w-4 animate-spin rounded-full border-2 border-current/30 border-t-current" /> Snima se…</>
              ) : saved ? (
                <><CheckCircle className="w-4 h-4" /> Sačuvano</>
              ) : saveError ? (
                <><AlertCircle className="w-4 h-4" /> Greška — pokušaj ponovo</>
              ) : (
                <><Save className="w-4 h-4" /> Sačuvaj</>
              )}
            </button>
          </div>
          {saveError && (
            <p className="w-full text-right text-xs text-red-600 sm:max-w-xs">{saveError}</p>
          )}
        </div>
      </div>

      {/* Tabs — horizontally scrollable on mobile, never overlap */}
      <div className="relative">
        <div className="scrollbar-none flex gap-2 overflow-x-auto rounded-3xl border border-[var(--color-border)] bg-white p-1.5 shadow-sm">
          {tabs.map(tab => (
            <button
              type="button"
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              suppressHydrationWarning
              className={`flex-shrink-0 touch-target flex items-center gap-2 whitespace-nowrap rounded-2xl px-4 py-2.5 text-sm font-bold transition-all ${
                activeTab === tab.id
                  ? 'bg-[var(--accent)] text-white shadow-sm'
                  : 'text-[var(--color-text-muted)] hover:bg-[var(--color-surface-2)] hover:text-[var(--color-text)]'
              }`}
            >
              <tab.icon className="w-3.5 h-3.5 flex-shrink-0" />
              {tab.label}
            </button>
          ))}
        </div>
        {/* Fade gradient signals more tabs to the right on mobile */}
        <div
          className="pointer-events-none absolute inset-y-0 right-0 w-10 rounded-r-3xl bg-gradient-to-l from-white to-transparent sm:hidden"
          aria-hidden="true"
        />
      </div>

      {/* Tab Content */}
      <div className="rounded-3xl border border-[var(--color-border)] bg-white p-4 shadow-sm min-[390px]:p-5 sm:p-6">
        {/* BASIC */}
        {activeTab === 'basic' && (
          <div className="space-y-5">
            <h2 className="border-b border-[var(--color-border)] pb-3 font-black text-[var(--color-text)]">Osnove informacije</h2>

            {/* Featured / hero toggle — prominent, at top of basic info */}
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(form.featured)}
              onClick={() => set('featured')(!form.featured)}
              className={`flex w-full items-center justify-between gap-4 rounded-2xl p-4 text-left transition-colors ${
                form.featured
                  ? 'border border-(--accent-border) bg-(--accent-soft)'
                  : 'border border-(--color-border) bg-(--color-surface-2) hover:border-(--accent-border)'
              }`}
            >
              <div>
                <div className="flex items-center gap-2">
                  <Star
                    className={`h-4 w-4 ${form.featured ? 'text-(--accent)' : 'text-(--color-text-muted)'}`}
                    fill={form.featured ? 'currentColor' : 'none'}
                  />
                  <span className={`text-sm font-black ${form.featured ? 'text-(--accent-dark)' : 'text-(--color-text)'}`}>
                    Istaknuto vozilo (Hero)
                  </span>
                </div>
                <p className="mt-0.5 pl-6 text-xs text-(--color-text-muted)">
                  Prikazuje se kao hero na početnoj strani.{' '}
                  <span className="font-semibold">Samo jedno vozilo može biti hero.</span>{' '}
                  Uključivanjem, prethodni hero se automatski isključuje.
                </p>
              </div>
              {/* Toggle switch */}
              <span
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  form.featured ? 'bg-(--accent)' : 'bg-(--color-border)'
                }`}
                aria-hidden="true"
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    form.featured ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </span>
            </button>

            {/* Showcase toggle — vehicle appears in "Aktuelna premium selekcija" */}
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(form.showcase)}
              onClick={() => set('showcase')(!form.showcase)}
              className={`flex w-full items-center justify-between gap-4 rounded-2xl p-4 text-left transition-colors ${
                form.showcase
                  ? 'border border-blue-200 bg-blue-50'
                  : 'border border-(--color-border) bg-(--color-surface-2) hover:border-blue-200'
              }`}
            >
              <div>
                <div className="flex items-center gap-2">
                  <LayoutGrid
                    className={`h-4 w-4 ${form.showcase ? 'text-blue-600' : 'text-(--color-text-muted)'}`}
                  />
                  <span className={`text-sm font-black ${form.showcase ? 'text-blue-700' : 'text-(--color-text)'}`}>
                    Aktuelna premium selekcija
                  </span>
                </div>
                <p className="mt-0.5 pl-6 text-xs text-(--color-text-muted)">
                  Prikazuje se u premium selekciji na početnoj strani.
                  Više vozila može biti u selekciji istovremeno.
                </p>
              </div>
              <span
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  form.showcase ? 'bg-blue-500' : 'bg-(--color-border)'
                }`}
                aria-hidden="true"
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    form.showcase ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </span>
            </button>

            {/* AKCIJA toggle — shows the "AKCIJA" / "OFERTË" promo badge on vehicle cards */}
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(form.onSale)}
              onClick={() => set('onSale')(!form.onSale)}
              className={`flex w-full items-center justify-between gap-4 rounded-2xl p-4 text-left transition-colors ${
                form.onSale
                  ? 'border border-(--accent-border) bg-(--accent-soft)'
                  : 'border border-(--color-border) bg-(--color-surface-2) hover:border-(--accent-border)'
              }`}
            >
              <div>
                <div className="flex items-center gap-2">
                  <Tag
                    className={`h-4 w-4 ${form.onSale ? 'text-(--accent)' : 'text-(--color-text-muted)'}`}
                  />
                  <span className={`text-sm font-black ${form.onSale ? 'text-(--accent-dark)' : 'text-(--color-text)'}`}>
                    AKCIJA — posebna ponuda
                  </span>
                </div>
                <p className="mt-0.5 pl-6 text-xs text-(--color-text-muted)">
                  Prikazuje zlatni &quot;AKCIJA&quot; badge na kartici vozila. Vidljivo na svim stranicama.
                </p>
              </div>
              <span
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  form.onSale ? 'bg-(--accent)' : 'bg-(--color-border)'
                }`}
                aria-hidden="true"
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    form.onSale ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </span>
            </button>

            {/* PRODATO badge toggle — visual-only badge; preserves vehicle status, URL, price, and inventory visibility */}
            <button
              type="button"
              role="switch"
              data-testid="toggle-sold-badge"
              aria-checked={Boolean(form.soldBadge)}
              onClick={() => set('soldBadge')(!form.soldBadge)}
              className={`flex w-full items-center justify-between gap-4 rounded-2xl p-4 text-left transition-colors ${
                form.soldBadge
                  ? 'border border-red-200 bg-red-50'
                  : 'border border-(--color-border) bg-(--color-surface-2) hover:border-red-200'
              }`}
            >
              <div>
                <div className="flex items-center gap-2">
                  <CheckCircle
                    className={`h-4 w-4 ${form.soldBadge ? 'text-red-600' : 'text-(--color-text-muted)'}`}
                  />
                  <span className={`text-sm font-black ${form.soldBadge ? 'text-red-700' : 'text-(--color-text)'}`}>
                    PRODATO: vizuelna značka
                  </span>
                </div>
                <p className="mt-0.5 pl-6 text-xs text-(--color-text-muted)">
                  Prikazuje crvenu značku &quot;PRODATO&quot; na kartici i stranici vozila. Samo vizuelna oznaka: ne menja status vozila, ne arhivira oglas i ne uklanja ga iz ponude.
                </p>
              </div>
              <span
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  form.soldBadge ? 'bg-red-600' : 'bg-(--color-border)'
                }`}
                aria-hidden="true"
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    form.soldBadge ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </span>
            </button>

            {/* PROMENI CENU toggle — shows crossed-out old price and new price in red */}
            <div
              className={`rounded-2xl transition-colors ${
                priceChangeEnabled
                  ? 'border border-red-200 bg-red-50/70'
                  : 'border border-(--color-border) bg-(--color-surface-2) hover:border-red-200'
              }`}
            >
              <button
                type="button"
                role="switch"
                data-testid="toggle-price-change"
                aria-checked={priceChangeEnabled}
                onClick={() => {
                  if (priceChangeEnabled) {
                    setPriceChangeEnabled(false);
                    setForm((f) => ({ ...f, previousPrice: null }));
                  } else {
                    setPriceChangeEnabled(true);
                    setForm((f) => ({
                      ...f,
                      previousPrice:
                        normalizePreviousPrice(f.previousPrice) ??
                        ((f.price ?? 0) > 0 ? (f.price ?? null) : null),
                    }));
                  }
                }}
                className="flex w-full items-center justify-between gap-4 p-4 text-left"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <TrendingDown
                      className={`h-4 w-4 ${priceChangeEnabled ? 'text-red-600' : 'text-(--color-text-muted)'}`}
                    />
                    <span className={`text-sm font-black ${priceChangeEnabled ? 'text-red-700' : 'text-(--color-text)'}`}>
                      Promeni cenu
                    </span>
                  </div>
                  <p className="mt-0.5 pl-6 text-xs text-(--color-text-muted)">
                    Prikazuje precrtanu staru cenu i novu cenu crvenom bojom na karticama i stranici vozila.
                  </p>
                </div>
                <span
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    priceChangeEnabled ? 'bg-red-600' : 'bg-(--color-border)'
                  }`}
                  aria-hidden="true"
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                      priceChangeEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>

              {priceChangeEnabled && (
                <div className="border-t border-red-200/80 px-4 pb-4 pt-3">
                  <div className="grid gap-3 sm:grid-cols-3 sm:items-end">
                    <Field label={`Stara cena (precrtana, ${form.currency})`}>
                      <Input
                        data-testid="input-previous-price"
                        className={inputCls}
                        type="number"
                        min={0}
                        value={form.previousPrice ?? ''}
                        onChange={(e) => {
                          const raw = e.target.value;
                          set('previousPrice')(raw === '' ? null : Number(raw));
                        }}
                        placeholder="7900"
                      />
                    </Field>
                    <Field label={`Nova cena (crvena, ${form.currency})`}>
                      <Input
                        data-testid="input-new-price"
                        className={inputCls}
                        type="number"
                        min={0}
                        value={form.price || ''}
                        onChange={(e) => set('price')(e.target.value === '' ? 0 : Number(e.target.value))}
                        placeholder="7500"
                      />
                    </Field>
                    <div
                      data-testid="price-change-preview"
                      className="rounded-xl border border-(--color-border) bg-white px-3.5 py-2.5"
                    >
                      <p className="text-[10px] font-bold uppercase tracking-wider text-(--color-text-muted)">
                        Pregled prikaza
                      </p>
                      {hasPriceChange({ price: form.price ?? 0, previousPrice: form.previousPrice }) ? (
                        <div className="mt-1">
                          <div className="text-xs font-semibold leading-tight text-(--color-text) line-through opacity-75">
                            {formatPrice(form.previousPrice as number, form.currency)}
                          </div>
                          <div className="text-base font-black leading-tight text-red-600">
                            {formatPrice(form.price ?? 0, form.currency)}
                          </div>
                        </div>
                      ) : (
                        <p className="mt-1 text-xs text-(--color-text-muted)">
                          Unesite staru i novu cenu (različite vrednosti).
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <Field label="Naziv oglasa" required>
              <Input className={inputCls} value={form.title} onChange={e => set('title')(e.target.value)} placeholder="BMW X5 xDrive30d M Sport" />
            </Field>
            <div className="grid sm:grid-cols-3 gap-4">
              <Field label="Brend" required>
                <Input className={inputCls} value={form.brand} onChange={e => set('brand')(e.target.value)} placeholder="BMW" />
              </Field>
              <Field label="Model" required>
                <Input className={inputCls} value={form.model} onChange={e => set('model')(e.target.value)} placeholder="X5" />
              </Field>
              <Field label="Generacija">
                <Input className={inputCls} value={form.generation} onChange={e => set('generation')(e.target.value)} placeholder="G05" />
              </Field>
            </div>
            <div className="grid sm:grid-cols-3 gap-4">
              <Field label="Godište" required>
                <Input className={inputCls} type="number" value={form.year} onChange={e => set('year')(+e.target.value)} min={1990} max={2030} />
              </Field>
              <Field label="Kilometraža" required>
                <Input className={inputCls} type="number" value={form.mileage} onChange={e => set('mileage')(+e.target.value)} placeholder="45000" />
              </Field>
              <Field label="Stanje" required>
                <Select className={selectCls} value={form.condition} onChange={e => set('condition')(e.target.value as VehicleCondition)}>
                  <option value="novo">Novo</option>
                  <option value="polovno">Polovno</option>
                  <option value="uvoz">Uvoz</option>
                </Select>
              </Field>
            </div>
            <div className="grid sm:grid-cols-4 gap-4">
              <Field label="Cena" required>
                <Input className={inputCls} type="number" value={form.price} onChange={e => set('price')(+e.target.value)} placeholder="25000" />
              </Field>
              <Field label="Valuta">
                <Select className={selectCls} value={form.currency} onChange={e => set('currency')(e.target.value as Currency)}>
                  <option value="EUR">EUR</option>
                  <option value="RSD">RSD</option>
                </Select>
              </Field>
              <Field label="PDV">
                <Select className={selectCls} value={form.vatMode ?? 'NONE'} onChange={e => set('vatMode')(e.target.value as VatMode)}>
                  <option value="INCLUDED">Cena uključuje PDV</option>
                  <option value="EXCLUDED">+ PDV</option>
                  <option value="NONE">Bez PDV informacije</option>
                </Select>
              </Field>
              <Field label="Registracija">
                <Input className={inputCls} value={form.registration} onChange={e => set('registration')(e.target.value)} placeholder="06/2025" />
              </Field>
            </div>
            <section className="rounded-3xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-4">
              <div className="mb-4 flex flex-col gap-1">
                <p className="text-sm font-black text-[var(--color-text)]">Partnerski auto plac</p>
                <p className="text-xs leading-5 text-[var(--color-text-muted)]">Dodelite vozilo kuriranom partneru. Kontakt override koristite samo kada ovo vozilo ima poseban broj ili kontakt osobu.</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Partner">
                  <Select className={selectCls} value={form.dealerId || ''} onChange={e => set('dealerId')(e.target.value || undefined)}>
                    <option value="">MojAutoDiler platforma / bez partnera</option>
                    {dealers.map((dealer) => (
                      <option key={dealer.id} value={dealer.id}>{dealer.name} - {dealer.location}</option>
                    ))}
                  </Select>
                </Field>
                <div className="rounded-2xl border border-white/70 bg-white/75 p-3 text-xs leading-5 text-[var(--color-text-muted)]">
                  {selectedDealer ? (
                    <>
                      <p className="font-black text-[var(--color-text)]">{selectedDealer.name}</p>
                      <p>{selectedDealer.location}</p>
                      <p>{selectedDealer.phone}</p>
                    </>
                  ) : (
                    <p>Bez partnera: koristi se glavni MojAutoDiler kontakt iz podesavanja.</p>
                  )}
                </div>
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                <Field label="Kontakt ime override">
                  <Input className={inputCls} value={form.contactName || ''} onChange={e => set('contactName')(e.target.value)} placeholder="npr. Menadzer prodaje" />
                </Field>
                <Field label="Telefon override">
                  <Input className={inputCls} value={form.contactPhone || ''} onChange={e => set('contactPhone')(e.target.value)} placeholder="+381..." />
                </Field>
                <Field label="Viber override">
                  <Input className={inputCls} value={form.contactViber || ''} onChange={e => set('contactViber')(e.target.value)} placeholder="+381..." />
                </Field>
              </div>
            </section>
            <Field label="Opis vozila">
              <TextArea
                className={inputCls}
                rows={5}
                value={form.description}
                onChange={e => set('description')(e.target.value)}
                placeholder="Detaljni opis vozila, istorija, stanje..."
              />
            </Field>
            <Field label="Napomene prodavca">
              <TextArea
                className={inputCls}
                rows={3}
                value={form.dealerNotes}
                onChange={e => set('dealerNotes')(e.target.value)}
                placeholder="Interne napomene..."
              />
            </Field>
          </div>
        )}

        {/* SPECS */}
        {activeTab === 'specs' && (
          <div className="space-y-5">
            <h2 className="border-b border-[var(--color-border)] pb-3 font-black text-[var(--color-text)]">Tehničke specifikacije</h2>
            <div className="grid sm:grid-cols-3 gap-4">
              <Field label="Gorivo">
                <Select className={selectCls} value={form.fuelType} onChange={e => set('fuelType')(e.target.value as FuelType)}>
                  <option value="benzin">Benzin</option>
                  <option value="dizel">Dizel</option>
                  <option value="hibrid">Hibrid</option>
                  <option value="elektricni">Električni</option>
                  <option value="plin">Plin (LPG)</option>
                  <option value="cng">CNG</option>
                </Select>
              </Field>
              <Field label="Menjač">
                <Select className={selectCls} value={form.transmission} onChange={e => set('transmission')(e.target.value as TransmissionType)}>
                  <option value="manuelni">Manuelni</option>
                  <option value="automatski">Automatski</option>
                  <option value="poluautomatski">Poluautomatski</option>
                </Select>
              </Field>
              <Field label="Pogon">
                <Select className={selectCls} value={form.drivetrain} onChange={e => set('drivetrain')(e.target.value as DrivetrainType)}>
                  <option value="prednji">Prednji (FWD)</option>
                  <option value="zadnji">Zadnji (RWD)</option>
                  <option value="4x4">4x4 (stalni)</option>
                  <option value="awd">AWD</option>
                </Select>
              </Field>
            </div>
            <div className="grid sm:grid-cols-3 gap-4">
              <Field label="Karoserija">
                <Select className={selectCls} value={form.bodyType} onChange={e => set('bodyType')(e.target.value as BodyType)}>
                  <option value="limuzina">Limuzina (Sedan)</option>
                  <option value="hatchback">Hatchback</option>
                  <option value="karavan">Karavan</option>
                  <option value="suv">SUV</option>
                  <option value="kupe">Kupe</option>
                  <option value="kabriolet">Kabriolet</option>
                  <option value="van">Van / Minivan</option>
                  <option value="pickup">Pickup</option>
                </Select>
              </Field>
              <Field label="Zapremina motora (cm³)">
                <Input className={inputCls} type="number" value={form.engineSize || ''} onChange={e => set('engineSize')(+e.target.value)} placeholder="1998" />
              </Field>
              <Field label="Snaga (KS)">
                <Input className={inputCls} type="number" value={form.horsepower || ''} onChange={e => set('horsepower')(+e.target.value)} placeholder="190" />
              </Field>
            </div>
            <div className="grid sm:grid-cols-3 gap-4">
              <Field label="Snaga (kW)">
                <Input className={inputCls} type="number" value={form.kilowatts || ''} onChange={e => set('kilowatts')(+e.target.value)} placeholder="140" />
              </Field>
              <Field label="Broj vrata">
                <Input className={inputCls} type="number" value={form.doors} onChange={e => set('doors')(+e.target.value)} min={2} max={6} />
              </Field>
              <Field label="Broj sedišta">
                <Input className={inputCls} type="number" value={form.seats} onChange={e => set('seats')(+e.target.value)} min={1} max={9} />
              </Field>
            </div>
            <div className="grid sm:grid-cols-3 gap-4">
              <Field label="Boja karoserije">
                <Input className={inputCls} value={form.color} onChange={e => set('color')(e.target.value)} placeholder="Siva metalik" />
              </Field>
              <Field label="Boja enterijera">
                <Input className={inputCls} value={form.interiorColor} onChange={e => set('interiorColor')(e.target.value)} placeholder="Crna koža" />
              </Field>
              <Field label="Zemlja porekla">
                <Input className={inputCls} value={form.origin} onChange={e => set('origin')(e.target.value)} placeholder="Nemačka" />
              </Field>
            </div>
            <Field label="VIN broj (opciono)">
              <Input className={inputCls} value={form.vin || ''} onChange={e => set('vin')(e.target.value)} placeholder="WBA..." />
            </Field>

            {/* carVertical — VIN provera */}
            <div className="rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/50 p-4 sm:p-5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-black uppercase tracking-[0.14em] text-[var(--accent-dark)]">
                  carVertical — VIN provera
                </span>
                <span className="rounded-md bg-white px-2 py-0.5 text-[10px] font-bold text-[var(--accent-dark)] border border-[var(--accent-border)]">
                  Affiliate URL
                </span>
              </div>
              <p className="mb-3.5 text-xs text-[var(--color-text-muted)]">
                Odaberite da li se za ovo vozilo generiše affiliate link sa predproverom VIN broja (pre-check URL sa <code className="font-mono text-[var(--accent-dark)]">uid=594</code> i <code className="font-mono text-[var(--accent-dark)]">sub3=VIN</code>) ili standardni affiliate link bez VIN-a.
              </p>
              <div className="flex flex-wrap gap-4">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-[var(--color-text)]">
                  <input
                    type="radio"
                    name="carVerticalVinMode"
                    value="WITH_VIN"
                    checked={form.carVerticalVinMode === 'WITH_VIN'}
                    onChange={() => set('carVerticalVinMode')('WITH_VIN')}
                    className="h-4 w-4 text-[var(--accent)] focus:ring-[var(--accent)]"
                  />
                  <span>Ima VIN (aktivira predproveru sa VIN brojem)</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-[var(--color-text)]">
                  <input
                    type="radio"
                    name="carVerticalVinMode"
                    value="NO_VIN"
                    checked={form.carVerticalVinMode !== 'WITH_VIN'}
                    onChange={() => set('carVerticalVinMode')('NO_VIN')}
                    className="h-4 w-4 text-[var(--accent)] focus:ring-[var(--accent)]"
                  />
                  <span>Nema VIN (standardni carVertical link bez VIN-a)</span>
                </label>
              </div>
            </div>
          </div>
        )}

        {/* EQUIPMENT */}
        {activeTab === 'equipment' && (
          <div className="space-y-7">
            <h2 className="border-b border-(--color-border) pb-3 font-black text-(--color-text)">Oprema i sigurnost</h2>

            <EquipmentPastePanel
              text={equipmentPasteText}
              onTextChange={setEquipmentPasteText}
              result={equipmentPasteResult}
              onRecognize={handleRecognizeEquipment}
              onClearText={() => {
                setEquipmentPasteText('');
                setEquipmentPasteResult(null);
              }}
              selectedByGroup={{
                equipment: form.equipment || [],
                safetyFeatures: form.safetyFeatures || [],
                features: form.features || [],
              }}
              onToggleCatalogItem={handleToggleCatalogItem}
            />

            <div>
              <p className="mb-3 flex items-center gap-2 text-sm font-bold text-(--color-text)">
                <Star className="h-4 w-4 text-(--accent)" /> Oprema
              </p>
              <EquipmentPicker
                predefined={EQUIPMENT_PRESETS}
                selected={form.equipment || []}
                onChange={set('equipment')}
              />
            </div>

            <div>
              <p className="mb-3 flex items-center gap-2 text-sm font-bold text-(--color-text)">
                <Shield className="h-4 w-4 text-(--accent)" /> Sigurnost
              </p>
              <EquipmentPicker
                predefined={SAFETY_PRESETS}
                selected={form.safetyFeatures || []}
                onChange={set('safetyFeatures')}
              />
            </div>

            <div>
              <p className="mb-3 flex items-center gap-2 text-sm font-bold text-(--color-text)">
                <CheckCircle className="h-4 w-4 text-(--accent)" /> Stanje vozila
              </p>
              <EquipmentPicker
                predefined={CONDITION_PRESETS}
                selected={form.features || []}
                onChange={set('features')}
              />
            </div>
          </div>
        )}

        {/* MEDIA */}
        {activeTab === 'media' && (
          <div className="space-y-6">
            <h2 className="border-b border-[var(--color-border)] pb-3 font-black text-[var(--color-text)]">Slike i video</h2>

            {/* Image upload */}
            <div>
              <p className="mb-3 flex items-center gap-2 text-sm font-bold text-[var(--color-text)]">
                <ImageIcon className="h-4 w-4 text-[var(--accent)]" /> Slike vozila
              </p>
              <label className="group flex cursor-pointer flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-[var(--color-border-strong)] bg-[var(--color-surface-2)] p-8 transition-all hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)]">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--accent-border)] bg-white text-[var(--accent)] transition-colors">
                  <Upload className="h-5 w-5" />
                </div>
                <div className="text-center">
                  <p className="text-sm font-bold text-[var(--color-text)]">Prevuci slike ili klikni za upload</p>
                  <p className="mt-1 text-xs text-[var(--color-text-muted)]">JPG, PNG, WebP · Max 10MB po slici</p>
                </div>
                <Input type="file" multiple accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleImageUpload} />
              </label>

              {imageSlots.length > 0 && (
                <SortableImageGrid
                  slots={imageSlots}
                  vehicleId={vehicle?.id}
                  onSlotsChange={setImageSlots}
                  onDelete={handleDeleteSlot}
                />
              )}
            </div>

            {/* Video upload (uploaded MP4 clips, stored in R2 like images) */}
            <div>
              <p className="mb-1 flex items-center gap-2 text-sm font-bold text-[var(--color-text)]">
                <Film className="h-4 w-4 text-[var(--accent)]" /> Video upload
              </p>
              <p className="mb-3 text-[11px] text-[var(--color-text-muted)]">
                Samo MP4 format · Iskorišćeno {usedVideoMb.toFixed(1)} MB / 30 MB · Preostalo {remainingVideoMb.toFixed(1)} MB
              </p>
              <label className={`group flex flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed p-8 transition-all ${
                remainingVideoMb <= 0
                  ? 'cursor-not-allowed border-[var(--color-border)] bg-[var(--color-surface-2)] opacity-50'
                  : 'cursor-pointer border-[var(--color-border-strong)] bg-[var(--color-surface-2)] hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)]'
              }`}>
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--accent-border)] bg-white text-[var(--accent)] transition-colors">
                  <Upload className="h-5 w-5" />
                </div>
                <div className="text-center">
                  <p className="text-sm font-bold text-[var(--color-text)]">
                    {remainingVideoMb <= 0 ? 'Dostignut je limit od 30 MB' : 'Otpremi MP4 video'}
                  </p>
                  <p className="mt-1 text-xs text-[var(--color-text-muted)]">MP4 · Max 30 MB ukupno po vozilu</p>
                </div>
                <Input
                  type="file"
                  multiple
                  accept="video/mp4"
                  className="hidden"
                  disabled={remainingVideoMb <= 0}
                  onChange={handleVideoUpload}
                />
              </label>

              <VideoUploadList slots={videoSlots} onDelete={handleDeleteVideoSlot} />
            </div>

            {/* Video / Embed */}
            <div>
              <p className="mb-1 flex items-center gap-2 text-sm font-bold text-[var(--color-text)]">
                <Video className="h-4 w-4 text-[var(--accent)]" /> Video embed
              </p>
              <p className="mb-3 text-[11px] text-[var(--color-text-muted)]">
                Nalepite YouTube URL, Instagram reel/post URL ili kompletan Instagram embed code.
                Vrednost se čuva automatski pri snimanju.
              </p>
              <TextArea
                className={inputCls}
                rows={3}
                value={videoEmbedInput}
                onChange={e => setVideoEmbedInput(e.target.value)}
                placeholder={"https://youtube.com/watch?v=…\nhttps://www.instagram.com/reel/…\n<blockquote class=\"instagram-media\" …"}
                style={{ fontFamily: 'monospace', fontSize: 12, resize: 'vertical' }}
              />
              {videoEmbedInput.trim() && (
                <button
                  type="button"
                  onClick={() => setVideoEmbedInput('')}
                  className="mt-1.5 flex items-center gap-1 text-[11px] text-(--color-text-muted) transition hover:text-red-500"
                >
                  <X className="h-3 w-3" /> Ukloni embed
                </button>
              )}
            </div>
          </div>
        )}

        {/* SEO & STATUS */}
        {activeTab === 'seo' && (
          <div className="space-y-5">
            <h2 className="border-b border-[var(--color-border)] pb-3 font-black text-[var(--color-text)]">SEO i status objave</h2>
            <Field label="Status objave">
              <Select className={selectCls} value={form.status} onChange={e => set('status')(e.target.value as VehicleStatus)}>
                <option value="draft">Draft (nevidljivo)</option>
                <option value="active">Aktivno (vidljivo)</option>
                <option value="hidden">Skriveno</option>
                <option value="sold">Prodano</option>
              </Select>
              <p className="mt-1 text-xs text-(--color-text-muted)">
                Istaknuto vozilo (hero) se upravlja u kartici{' '}
                <strong>Osnovno</strong>.
                {form.featured && <span className="ml-1 font-bold text-(--accent-dark)">★ Trenutno istaknuto</span>}
              </p>
            </Field>
            <Field label="SEO Slug (URL putanja)">
              <Input
                className={inputCls}
                value={form.seoSlug}
                onChange={e => set('seoSlug')(e.target.value)}
                placeholder="bmw-x5-xdrive30d-2022"
              />
              <p className="mt-1 text-xs text-[var(--color-text-muted)]">/vozilo/{form.seoSlug || 'slug'}</p>
            </Field>
            <div>
              <p className="mb-3 flex items-center gap-2 text-sm font-bold text-[var(--color-text)]">
                <Tag className="h-4 w-4 text-[var(--accent)]" /> Tagovi
              </p>
              <TagInput
                label="tag"
                tags={stripInternalVehicleTags(form.tags)}
                onChange={(nextTags) => set('tags')(stripInternalVehicleTags(nextTags))}
              />
            </div>

            {/* Summary */}
            <div className="space-y-2 rounded-3xl border border-[var(--color-border)] bg-[var(--color-surface-2)] p-4">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--color-text-muted)]">Pregled pre objave</p>
              {[
                { label: 'Naziv', val: form.title, ok: !!form.title },
                { label: 'Slike', val: `${imageSlots.filter(s => s.uploadedUrl).length} slike`, ok: imageSlots.some(s => s.uploadedUrl) },
                { label: 'Cena', val: form.price ? `${form.price} ${form.currency}` : '—', ok: !!form.price },
                { label: 'PDV', val: form.vatMode === 'INCLUDED' ? 'Cena uključuje PDV' : form.vatMode === 'EXCLUDED' ? '+ PDV' : 'Bez informacije', ok: true },
                { label: 'Opis', val: form.description ? 'Postoji' : 'Nedostaje', ok: !!form.description },
                { label: 'SEO slug', val: form.seoSlug || '—', ok: !!form.seoSlug },
              ].map(row => (
                <div key={row.label} className="flex items-center justify-between text-sm">
                  <span className="text-[var(--color-text-muted)]">{row.label}</span>
                  <span className={row.ok ? 'text-emerald-400' : 'text-amber-400'}>{row.val}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Social media creative generator modal */}
      {showCreative && vehicle?.id && (
        <SocialCreativeGenerator
          vehicle={vehicle}
          dealerName={form.contactName || selectedDealer?.name || 'Moja Auto Diler'}
          dealerPhone={form.contactPhone || selectedDealer?.phone || ''}
          onClose={() => setShowCreative(false)}
        />
      )}

      {/* AI Marketing Image Generator modal */}
      {showMarketing && vehicle?.id && vehicle?.slug && (
        <MarketingImageGenerator
          vehicleId={vehicle.id}
          vehicleSlug={vehicle.slug}
          onClose={() => setShowMarketing(false)}
        />
      )}
    </div>
  );
}

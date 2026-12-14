'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle, MapPin, Phone, Plus, Save, ShieldCheck, X, XCircle } from 'lucide-react';
import type { Dealer } from '@/types/vehicle';
import AdminCarVerticalDealerShortcut from './AdminCarVerticalDealerShortcut';

interface Props {
  readonly dealers: Dealer[];
}

interface DealerFormState {
  name: string;
  slug: string;
  logo: string;
  phone: string;
  viber: string;
  instagram: string;
  facebook: string;
  location: string;
  address: string;
  locationName: string;
  googleMapsEmbedUrl: string;
  googleMapsUrl: string;
  description: string;
  workingHours: string;
  isVerified: boolean;
  status: 'active' | 'hidden';
}

const emptyForm: DealerFormState = {
  name: '',
  slug: '',
  logo: '',
  phone: '',
  viber: '',
  instagram: '',
  facebook: '',
  location: '',
  address: '',
  locationName: '',
  googleMapsEmbedUrl: '',
  googleMapsUrl: '',
  description: '',
  workingHours: '',
  isVerified: true,
  status: 'active',
};

function dealerToForm(dealer: Dealer): DealerFormState {
  return {
    name: dealer.name ?? '',
    slug: dealer.slug ?? '',
    logo: dealer.logo ?? '',
    phone: dealer.phone ?? '',
    viber: dealer.viber ?? '',
    instagram: dealer.instagram ?? '',
    facebook: dealer.facebook ?? '',
    location: dealer.location ?? '',
    address: dealer.address ?? '',
    locationName: dealer.locationName ?? '',
    googleMapsEmbedUrl: dealer.googleMapsEmbedUrl ?? '',
    googleMapsUrl: dealer.googleMapsUrl ?? '',
    description: dealer.description ?? '',
    workingHours: dealer.workingHours ?? '',
    isVerified: dealer.isVerified !== false,
    status: dealer.status === 'hidden' ? 'hidden' : 'active',
  };
}

export default function AdminDealersClient({ dealers: initialDealers }: Props) {
  const router = useRouter();
  const formRef = useRef<HTMLElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const [dealers, setDealers] = useState(initialDealers);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<DealerFormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const editingDealer = editingId ? dealers.find((d) => d.id === editingId) ?? null : null;

  const bringFormIntoView = () => {
    if (typeof window === 'undefined') return;
    window.requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      nameInputRef.current?.focus({ preventScroll: true });
    });
  };

  const startNew = (preserveFeedback = false, focusForm = false) => {
    setEditingId(null);
    setForm(emptyForm);
    setError('');
    if (!preserveFeedback) setFeedback('');
    if (focusForm) {
      bringFormIntoView();
    }
  };

  const startEdit = (dealer: Dealer) => {
    setEditingId(dealer.id);
    setForm(dealerToForm(dealer));
    setError('');
    setFeedback('');
    bringFormIntoView();
  };

  const update = <K extends keyof DealerFormState>(key: K, value: DealerFormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const save = async () => {
    const name = form.name.trim();
    const phone = form.phone.trim();
    const location = form.location.trim();
    if (!name || !phone || !location) {
      setError('Naziv, telefon i lokacija su obavezni.');
      return;
    }

    setSaving(true);
    setError('');
    setFeedback('');
    const targetId = editingId;

    try {
      const res = await fetch(targetId ? `/api/admin/dealers/${targetId}` : '/api/admin/dealers', {
        method: targetId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          slug: form.slug.trim(),
          logo: form.logo.trim(),
          phone,
          viber: form.viber.trim(),
          instagram: form.instagram.trim(),
          facebook: form.facebook.trim(),
          location,
          address: form.address.trim(),
          locationName: form.locationName.trim(),
          googleMapsEmbedUrl: form.googleMapsEmbedUrl.trim(),
          googleMapsUrl: form.googleMapsUrl.trim(),
          description: form.description.trim(),
          workingHours: form.workingHours.trim(),
          isVerified: form.isVerified,
          status: form.status,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { dealer?: Dealer; error?: string };
      if (!res.ok || !data.dealer) {
        setError(data.error ?? `Greška ${res.status}`);
        return;
      }

      const saved = data.dealer;
      setDealers((items) =>
        targetId ? items.map((d) => (d.id === targetId ? saved : d)) : [...items, saved],
      );
      setFeedback(
        targetId
          ? `Partner "${saved.name}" je sačuvan.`
          : `Novi partner "${saved.name}" je dodat.`,
      );
      startNew(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mrežna greška pri čuvanju partnera.');
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (dealer: Dealer) => {
    if (togglingId === dealer.id) return;
    const prevStatus = dealer.status;
    const nextStatus = prevStatus === 'active' ? 'hidden' : 'active';

    setTogglingId(dealer.id);
    setError('');
    setFeedback('');
    setDealers((items) =>
      items.map((d) => (d.id === dealer.id ? { ...d, status: nextStatus } : d)),
    );

    try {
      const res = await fetch(`/api/admin/dealers/${dealer.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = (await res.json().catch(() => ({}))) as { dealer?: Dealer; error?: string };
      if (!res.ok || !data.dealer) {
        throw new Error(data.error ?? `Greška ${res.status}`);
      }

      const updated = data.dealer;
      setDealers((items) => items.map((d) => (d.id === dealer.id ? updated : d)));
      if (editingId === dealer.id) {
        setForm((current) => ({ ...current, status: updated.status }));
      }
      setFeedback(
        updated.status === 'hidden'
          ? `Partner "${updated.name}" je sakriven.`
          : `Partner "${updated.name}" je sada vidljiv.`,
      );
      router.refresh();
    } catch (err) {
      setDealers((items) =>
        items.map((d) => (d.id === dealer.id ? { ...d, status: prevStatus } : d)),
      );
      setError(err instanceof Error ? err.message : 'Greška pri promeni vidljivosti partnera.');
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="space-y-5 p-3 min-[390px]:space-y-6 min-[390px]:p-4 sm:p-6 lg:p-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--accent-dark)]">Partnerska mreža</p>
          <h1 className="mt-2 text-3xl font-black text-[var(--color-text)]" style={{ fontFamily: 'var(--font-display)' }}>Auto placevi</h1>
          <p className="mt-2 text-sm text-[var(--color-text-muted)]">{dealers.length} kuriranih partnera u mreži</p>
        </div>
        <button
          type="button"
          data-testid="dealer-new-btn"
          onClick={() => startNew(false, true)}
          className="btn-gold inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm"
        >
          <Plus size={15} />
          Novi partner
        </button>
      </div>

      <AdminCarVerticalDealerShortcut variant="card" />

      {feedback && (
        <div
          data-testid="dealer-feedback"
          className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800"
        >
          {feedback}
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_420px] xl:items-start">
        <section className="grid content-start gap-3">
          {dealers.map((dealer) => {
            const isEditing = editingId === dealer.id;
            const isToggling = togglingId === dealer.id;
            const isActive = dealer.status === 'active';
            return (
              <article
                key={dealer.id}
                data-testid={`dealer-card-${dealer.id}`}
                className={`rounded-3xl border bg-white p-4 shadow-sm transition min-[390px]:p-5 ${
                  isEditing
                    ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]/40'
                    : 'border-[var(--color-border)]'
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2
                        className="break-words text-lg font-black text-[var(--color-text)]"
                        style={{ fontFamily: 'var(--font-display)' }}
                      >
                        {dealer.name}
                      </h2>
                      {dealer.isVerified && <Badge icon={<ShieldCheck size={12} />} label="Verifikovan" />}
                      <span
                        data-testid={`dealer-status-badge-${dealer.id}`}
                        className={`rounded-full border px-2 py-1 text-[10px] font-black uppercase ${
                          isActive
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-neutral-200 bg-neutral-100 text-neutral-600'
                        }`}
                      >
                        {isActive ? 'Aktivan' : 'Skriven'}
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2 text-xs text-[var(--color-text-muted)]">
                      <span className="inline-flex items-center gap-1 break-words">
                        <MapPin size={13} className="shrink-0" />
                        {dealer.location}
                      </span>
                      <span className="inline-flex items-center gap-1 break-words">
                        <Phone size={13} className="shrink-0" />
                        {dealer.phone}
                      </span>
                    </div>
                    {dealer.description && (
                      <p className="mt-3 line-clamp-2 break-words text-sm leading-6 text-[var(--color-text-muted)]">
                        {dealer.description}
                      </p>
                    )}
                  </div>

                  <div className="grid shrink-0 grid-cols-2 gap-2 sm:w-48">
                    <button
                      type="button"
                      data-testid={`dealer-edit-btn-${dealer.id}`}
                      onClick={() => startEdit(dealer)}
                      className={`inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-xl border px-3 text-xs font-bold transition ${
                        isEditing
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                          : 'border-[var(--color-border)] bg-white text-[var(--color-text-2)] hover:border-[var(--accent-border)] hover:text-[var(--accent-dark)]'
                      }`}
                    >
                      Uredi
                    </button>
                    <button
                      type="button"
                      data-testid={`dealer-toggle-btn-${dealer.id}`}
                      disabled={isToggling}
                      onClick={() => toggleStatus(dealer)}
                      className={`inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-xl border px-3 text-xs font-bold transition disabled:opacity-50 ${
                        isActive
                          ? 'border-amber-200 bg-amber-50/70 text-amber-800 hover:bg-amber-100'
                          : 'border-emerald-200 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100'
                      }`}
                    >
                      {isToggling ? '...' : isActive ? 'Sakrij' : 'Prikaži'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>

        <aside
          ref={formRef}
          data-testid="dealer-form-panel"
          className={`scroll-mt-6 rounded-3xl border bg-white p-4 shadow-sm transition min-[390px]:p-5 ${
            editingId
              ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/25'
              : 'border-[var(--color-border)]'
          }`}
        >
          {editingId ? (
            <div className="flex items-start justify-between gap-2 rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/70 px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--accent-dark)]">
                  Uređivanje partnera
                </p>
                <p className="truncate text-sm font-black text-[var(--color-text)]">
                  {editingDealer?.name || form.name}
                </p>
              </div>
              <button
                type="button"
                data-testid="dealer-cancel-edit-btn"
                onClick={() => startNew(false)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[var(--color-text-muted)] hover:bg-white hover:text-[var(--color-text)]"
              >
                <X size={13} />
                Otkaži
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--color-text-placeholder)]">
                Novi partner
              </p>
            </div>
          )}
          <div className="mt-4 space-y-3">
            <Field label="Naziv"><Input inputRef={nameInputRef} testId="dealer-input-name" value={form.name} onChange={(v) => update('name', v)} /></Field>
            <Field label="Slug"><Input testId="dealer-input-slug" value={form.slug} onChange={(v) => update('slug', v)} placeholder="auto-plac-ime" /></Field>
            <div className="grid gap-3 min-[390px]:grid-cols-2">
              <Field label="Telefon"><Input testId="dealer-input-phone" value={form.phone} onChange={(v) => update('phone', v)} /></Field>
              <Field label="Viber"><Input testId="dealer-input-viber" value={form.viber} onChange={(v) => update('viber', v)} /></Field>
            </div>
            <Field label="Lokacija"><Input testId="dealer-input-location" value={form.location} onChange={(v) => update('location', v)} placeholder="Preševo, Srbija" /></Field>
            <Field label="Adresa"><Input testId="dealer-input-address" value={form.address} onChange={(v) => update('address', v)} /></Field>
            <Field label="Naziv lokacije na mapi"><Input testId="dealer-input-location-name" value={form.locationName} onChange={(v) => update('locationName', v)} placeholder="Naziv koji se prikazuje uz mapu" /></Field>
            <Field label="Google Maps embed URL"><Input testId="dealer-input-maps-embed" value={form.googleMapsEmbedUrl} onChange={(v) => update('googleMapsEmbedUrl', v)} placeholder="https://www.google.com/maps/embed?pb=..." /></Field>
            <Field label="Google Maps URL (otvaranje)"><Input testId="dealer-input-maps-url" value={form.googleMapsUrl} onChange={(v) => update('googleMapsUrl', v)} placeholder="https://maps.google.com/?q=..." /></Field>
            <div className="grid gap-3 min-[390px]:grid-cols-2">
              <Field label="Instagram"><Input testId="dealer-input-instagram" value={form.instagram} onChange={(v) => update('instagram', v)} /></Field>
              <Field label="Facebook"><Input testId="dealer-input-facebook" value={form.facebook} onChange={(v) => update('facebook', v)} /></Field>
            </div>
            <Field label="Radno vreme"><Input testId="dealer-input-hours" value={form.workingHours} onChange={(v) => update('workingHours', v)} /></Field>
            <Field label="Opis">
              <textarea
                data-testid="dealer-input-description"
                value={form.description}
                onChange={(e) => update('description', e.target.value)}
                rows={3}
                className="input-premium w-full resize-none rounded-2xl px-3 py-3 text-sm"
              />
            </Field>
            <div className="grid gap-3 min-[390px]:grid-cols-2">
              <Toggle label="Verifikovan" value={form.isVerified} onChange={(v) => update('isVerified', v)} />
              <Toggle label="Aktivan" value={form.status !== 'hidden'} onChange={(v) => update('status', v ? 'active' : 'hidden')} />
            </div>
            {error && (
              <p data-testid="dealer-error" className="rounded-2xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
                {error}
              </p>
            )}
            <button
              type="button"
              data-testid="dealer-save-btn"
              onClick={save}
              disabled={saving}
              className="btn-gold inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-sm disabled:opacity-60"
            >
              <Save size={15} />
              {saving ? 'Čuva se...' : editingId ? 'Sačuvaj izmene' : 'Sačuvaj partnera'}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Badge({ icon, label }: { readonly icon: React.ReactNode; readonly label: string }) {
  return <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-1 text-[10px] font-black text-[var(--accent-dark)]">{icon}{label}</span>;
}

function Field({ label, children }: { readonly label: string; readonly children: React.ReactNode }) {
  return <label className="block"><span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--color-text-muted)]">{label}</span>{children}</label>;
}

function Input({
  value,
  onChange,
  placeholder,
  testId,
  inputRef,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly placeholder?: string;
  readonly testId?: string;
  readonly inputRef?: React.RefObject<HTMLInputElement | null>;
}) {
  return (
    <input
      ref={inputRef}
      data-testid={testId}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="input-premium w-full rounded-2xl px-3 py-3 text-sm"
    />
  );
}

function Toggle({ label, value, onChange }: { readonly label: string; readonly value: boolean; readonly onChange: (value: boolean) => void }) {
  return (
    <button type="button" onClick={() => onChange(!value)} className={`flex min-h-11 items-center justify-center gap-2 rounded-2xl border px-3 text-sm font-bold ${value ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-neutral-200 bg-neutral-100 text-neutral-500'}`}>
      {value ? <CheckCircle size={15} /> : <XCircle size={15} />}
      {label}
    </button>
  );
}

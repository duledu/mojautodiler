'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  ShieldCheck,
  User,
} from 'lucide-react';
import type { AdminSessionRole } from '@/lib/admin-auth';

interface Props {
  readonly locale: string;
  readonly user: {
    readonly email: string;
    readonly name: string;
    readonly role: AdminSessionRole;
    readonly mustChangePassword: boolean;
    readonly hasDbAccount: boolean;
  };
  readonly firstLoginPrompt?: boolean;
}

export default function BlogAccountClient({
  locale,
  user,
  firstLoginPrompt = false,
}: Props) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const requirePasswordChange = user.mustChangePassword || firstLoginPrompt;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (newPassword.length < 8) {
      setError('Nova lozinka mora imati najmanje 8 karaktera.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Nova lozinka i potvrda lozinke se ne poklapaju.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        error?: string;
        redirectTo?: string;
      };
      if (!res.ok || !data.success) {
        setError(data.error || `Greška pri promeni lozinke (${res.status}).`);
        return;
      }

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccess('Lozinka je uspešno promenjena.');

      if (requirePasswordChange) {
        window.location.href = data.redirectTo || `/${locale}/admin/blog`;
      }
    } catch {
      setError('Mrežna greška pri promeni lozinke.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-4 lg:p-8">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1
            className="text-2xl font-extrabold text-[var(--color-text)]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Moj nalog i bezbednost
          </h1>
          <p className="mt-1 text-sm text-[var(--color-text-muted)]">
            Podešavanja naloga za pristup Auto magazinu
          </p>
        </div>

        {!user.mustChangePassword && (
          <Link
            href={`/${locale}/admin/blog`}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-[var(--color-border)] bg-white px-4 py-2.5 text-xs font-bold text-[var(--color-text-2)] transition hover:border-[var(--accent-border)]"
          >
            <ArrowLeft size={14} />
            Nazad na Auto magazin
          </Link>
        )}
      </div>

      {requirePasswordChange && (
        <div
          data-testid="first-login-password-banner"
          className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-900"
        >
          <ShieldCheck size={18} className="mt-0.5 shrink-0 text-amber-700" />
          <div>
            <p className="font-bold">Obavezna promena lozinke pri prvoj prijavi</p>
            <p className="mt-0.5">
              Pre ulaska u uređivački dashboard Auto magazina potrebno je da postavite novu lozinku (najmanje 8 karaktera).
            </p>
          </div>
        </div>
      )}

      {/* Profile Summary */}
      <section className="rounded-3xl border border-[var(--color-border)] bg-white p-5 shadow-xs sm:p-6">
        <h2 className="mb-4 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[var(--color-text)]">
          <User size={15} className="text-[var(--accent-dark)]" />
          Podaci o nalogu
        </h2>
        <dl className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl bg-[var(--color-surface-2)]/60 p-3.5">
            <dt className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
              Ime
            </dt>
            <dd className="mt-1 text-sm font-bold text-[var(--color-text)]">{user.name}</dd>
          </div>
          <div className="rounded-2xl bg-[var(--color-surface-2)]/60 p-3.5">
            <dt className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
              Email
            </dt>
            <dd className="mt-1 break-all text-sm font-bold text-[var(--color-text)]">
              {user.email}
            </dd>
          </div>
          <div className="rounded-2xl bg-[var(--color-surface-2)]/60 p-3.5">
            <dt className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
              Uloga
            </dt>
            <dd className="mt-1 text-sm font-bold text-[var(--accent-dark)]">
              {user.role === 'BLOG_EDITOR'
                ? 'Urednik Auto magazina (BLOG_EDITOR)'
                : `Administrator (${user.role})`}
            </dd>
          </div>
        </dl>
      </section>

      {/* Password Change Form */}
      <section className="rounded-3xl border border-[var(--color-border)] bg-white p-5 shadow-xs sm:p-6">
        <h2 className="mb-4 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[var(--color-text)]">
          <KeyRound size={15} className="text-[var(--accent-dark)]" />
          Promena lozinke
        </h2>

        {!user.hasDbAccount ? (
          <p className="text-xs leading-5 text-[var(--color-text-muted)]">
            Ovaj administratorski nalog koristi pristupne podatke iz okruženja i ne menja lozinku kroz ovu formu.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
                <AlertCircle size={15} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {success && (
              <div className="flex items-center gap-2 rounded-2xl border border-green-200 bg-green-50 px-4 py-3 text-xs font-semibold text-green-800">
                <CheckCircle2 size={15} className="shrink-0" />
                <span>{success}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="current-password"
                className="block text-xs font-bold uppercase tracking-wider text-[var(--color-text-muted)]"
              >
                Trenutna lozinka
              </label>
              <input
                id="current-password"
                type="password"
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="input-premium w-full rounded-2xl px-3.5 py-3 text-sm"
                suppressHydrationWarning
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="new-password"
                  className="block text-xs font-bold uppercase tracking-wider text-[var(--color-text-muted)]"
                >
                  Nova lozinka (min. 8 karaktera)
                </label>
                <input
                  id="new-password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="input-premium w-full rounded-2xl px-3.5 py-3 text-sm"
                  suppressHydrationWarning
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="confirm-password"
                  className="block text-xs font-bold uppercase tracking-wider text-[var(--color-text-muted)]"
                >
                  Potvrda nove lozinke
                </label>
                <input
                  id="confirm-password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="input-premium w-full rounded-2xl px-3.5 py-3 text-sm"
                  suppressHydrationWarning
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="btn-gold inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl px-5 text-sm font-bold disabled:opacity-50"
              suppressHydrationWarning
            >
              <KeyRound size={15} />
              {submitting ? 'Čuvanje lozinke...' : 'Sačuvaj novu lozinku'}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}

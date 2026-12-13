'use client';

import { AlertTriangle, Check, HelpCircle, Sparkles, X } from 'lucide-react';
import {
  EQUIPMENT_GROUP_LABELS,
  type AmbiguousEquipmentItem,
  type EquipmentCatalogItem,
} from '@/lib/equipment-parser';

export interface EquipmentPasteResultState {
  readonly newlyAdded: readonly EquipmentCatalogItem[];
  readonly alreadySelected: readonly EquipmentCatalogItem[];
  readonly ambiguous: readonly AmbiguousEquipmentItem[];
  readonly unrecognized: readonly string[];
}

interface Props {
  readonly text: string;
  readonly onTextChange: (value: string) => void;
  readonly result: EquipmentPasteResultState | null;
  readonly onRecognize: () => void;
  readonly onClearText: () => void;
  readonly selectedByGroup: {
    readonly equipment: readonly string[];
    readonly safetyFeatures: readonly string[];
    readonly features: readonly string[];
  };
  readonly onToggleCatalogItem: (item: EquipmentCatalogItem) => void;
}

function isCatalogItemSelected(
  selectedByGroup: Props['selectedByGroup'],
  item: EquipmentCatalogItem,
): boolean {
  return selectedByGroup[item.group].includes(item.label);
}

export default function EquipmentPastePanel({
  text,
  onTextChange,
  result,
  onRecognize,
  onClearText,
  selectedByGroup,
  onToggleCatalogItem,
}: Props) {
  const hasText = text.trim().length > 0;

  return (
    <section className="space-y-4 rounded-3xl border border-(--accent-border) bg-(--accent-soft)/45 p-4 sm:p-5">
      <div className="space-y-1">
        <label
          htmlFor="equipment-paste-input"
          className="flex items-center gap-2 text-sm font-black text-(--color-text)"
        >
          <Sparkles className="h-4 w-4 shrink-0 text-(--accent)" />
          <span>Nalepi spisak opreme</span>
        </label>
        <p className="text-xs leading-5 text-(--color-text-muted)">
          Nalepi spisak iz oglasa (odvojeni redovi, zarezi, bulleti ili sve u jednom redu).
          Klikom na dugme prepoznaju se samo sigurna poklapanja u formi, a sve izmene se čuvaju tek kada klikneš Sačuvaj.
        </p>
      </div>

      <textarea
        id="equipment-paste-input"
        data-testid="equipment-paste-textarea"
        rows={4}
        value={text}
        onChange={(e) => onTextChange(e.target.value)}
        placeholder={'Primer:\n• ACC, parking kamera, LED zadnja svetla\n• Parking senzori, virtuelni kokpit, servisna knjiga'}
        className="input-premium w-full rounded-2xl bg-white px-3.5 py-3 text-sm leading-6"
        suppressHydrationWarning
      />

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <button
          type="button"
          data-testid="equipment-recognize-btn"
          onClick={onRecognize}
          disabled={!hasText}
          suppressHydrationWarning
          className="btn-gold inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto"
        >
          <Sparkles className="h-4 w-4 shrink-0" />
          <span>Prepoznaj opremu</span>
        </button>

        {(hasText || result !== null) && (
          <button
            type="button"
            data-testid="equipment-clear-btn"
            onClick={onClearText}
            suppressHydrationWarning
            className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-(--color-border) bg-white px-4 text-xs font-bold text-(--color-text-muted) transition hover:border-(--accent-border) hover:text-(--color-text) sm:w-auto"
          >
            <X className="h-3.5 w-3.5 shrink-0" />
            <span>Očisti tekst</span>
          </button>
        )}
      </div>

      {result && (
        <div
          data-testid="equipment-parse-results"
          className="space-y-3 rounded-2xl border border-(--color-border) bg-white p-3.5 sm:p-4"
        >
          {/* Newly added summary */}
          <div data-testid="equipment-newly-added" className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-black uppercase tracking-[0.12em] text-(--color-text)">
                Dodato novih stavki: {result.newlyAdded.length}
              </p>
              {result.alreadySelected.length > 0 && (
                <span className="text-xs font-semibold text-(--color-text-muted)">
                  Već je bilo označeno: {result.alreadySelected.length}
                </span>
              )}
            </div>

            {result.newlyAdded.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {result.newlyAdded.map((item) => (
                  <span
                    key={`${item.group}:${item.label}`}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800"
                  >
                    <Check className="h-3 w-3 shrink-0" />
                    <span className="break-words">{item.label}</span>
                    {item.group !== 'equipment' && (
                      <span className="rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                        {EQUIPMENT_GROUP_LABELS[item.group]}
                      </span>
                    )}
                  </span>
                ))}
              </div>
            ) : result.alreadySelected.length > 0 ? (
              <p className="text-xs text-(--color-text-muted)">
                Dodato novih stavki: 0. Sve prepoznate stavke ({result.alreadySelected.length}) su već označene.
              </p>
            ) : (
              <p className="text-xs text-(--color-text-muted)">
                Nijedna sigurna stavka nije prepoznata iz unetog teksta.
              </p>
            )}
          </div>

          {/* Ambiguous items requiring manual verification */}
          {result.ambiguous.length > 0 && (
            <div
              data-testid="equipment-ambiguous-list"
              className="space-y-2.5 border-t border-(--color-border) pt-3"
            >
              <p className="flex items-center gap-1.5 text-xs font-black uppercase tracking-[0.12em] text-amber-800">
                <HelpCircle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>Dvosmislene stavke za ručnu proveru ({result.ambiguous.length})</span>
              </p>
              <div className="space-y-2">
                {result.ambiguous.map((entry) => (
                  <div
                    key={entry.raw}
                    className="rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 sm:p-3"
                  >
                    <p className="break-words text-xs font-bold text-amber-950">
                      &quot;{entry.raw}&quot;
                    </p>
                    <p className="mt-0.5 text-[11px] text-amber-800">
                      Nije automatski označeno. Izaberi odgovarajuću opciju ako želiš:
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {entry.suggestions.map((suggestion) => {
                        const checked = isCatalogItemSelected(selectedByGroup, suggestion);
                        return (
                          <button
                            key={`${suggestion.group}:${suggestion.label}`}
                            type="button"
                            aria-pressed={checked}
                            onClick={() => onToggleCatalogItem(suggestion)}
                            suppressHydrationWarning
                            className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                              checked
                                ? 'border-(--accent) bg-(--accent) text-white'
                                : 'border-amber-300 bg-white text-(--color-text) hover:border-(--accent-border) hover:bg-(--accent-soft)'
                            }`}
                          >
                            {checked && <Check className="h-3 w-3 shrink-0" />}
                            <span>{suggestion.label}</span>
                            {suggestion.group !== 'equipment' && (
                              <span
                                className={`text-[10px] font-semibold ${
                                  checked ? 'text-white/90' : 'text-(--color-text-muted)'
                                }`}
                              >
                                ({EQUIPMENT_GROUP_LABELS[suggestion.group]})
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Unrecognized items */}
          {result.unrecognized.length > 0 && (
            <div
              data-testid="equipment-unrecognized-list"
              className="space-y-2 border-t border-(--color-border) pt-3"
            >
              <p className="flex items-center gap-1.5 text-xs font-black uppercase tracking-[0.12em] text-(--color-text-muted)">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>Neprepoznate stavke za ručnu proveru ({result.unrecognized.length})</span>
              </p>
              <ul className="flex flex-wrap gap-1.5">
                {result.unrecognized.map((item) => (
                  <li
                    key={item}
                    className="max-w-full break-words rounded-lg border border-(--color-border) bg-(--color-surface-2) px-2.5 py-1 text-xs font-medium text-(--color-text-2)"
                  >
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

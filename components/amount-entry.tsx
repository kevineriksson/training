"use client";

import { macrosFor } from "@/lib/nutrition";

export interface AmountEntryFood {
  id: string;
  name: string;
  servingGrams: number | null;
  servingLabel: string | null;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
}

const QUICK_STEPS = [-50, -10, +10, +50];

/**
 * The amount step. Nothing is logged until a real number is entered — the serving size is only
 * ever a starting suggestion, because what actually went on the plate is the point of the entry.
 * Macros update live so the number can be sanity-checked before it's committed.
 */
export function AmountEntry({
  food,
  grams,
  onGramsChange,
  onConfirm,
  onBack,
  busy = false,
  confirmLabel = "Add",
}: {
  food: AmountEntryFood;
  grams: string;
  onGramsChange: (value: string) => void;
  onConfirm: () => void;
  onBack: () => void;
  busy?: boolean;
  confirmLabel?: string;
}) {
  const amount = Number(grams);
  const valid = grams.trim() !== "" && !Number.isNaN(amount) && amount > 0;
  const preview = valid ? macrosFor(food, amount) : null;

  function step(delta: number) {
    const next = Math.max(0, (Number.isNaN(amount) ? 0 : amount) + delta);
    onGramsChange(String(Math.round(next)));
  }

  return (
    <div className="flex flex-col gap-3 rounded-md border p-3" style={{ borderColor: "var(--on-target)" }}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="min-w-0 flex-1 truncate text-sm font-medium">{food.name}</p>
        <button
          type="button"
          onClick={onBack}
          className="min-h-12 shrink-0 text-xs text-muted-foreground"
          style={{ touchAction: "manipulation" }}
        >
          Back
        </button>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-xs text-muted-foreground">
          How many grams?
          {food.servingGrams ? ` (1 ${food.servingLabel ?? "serving"} = ${food.servingGrams}g)` : ""}
        </span>
        <div className="flex items-center gap-2">
          <input
            inputMode="decimal"
            autoFocus
            value={grams}
            onChange={(e) => onGramsChange(e.target.value.replace(/[^\d.]/g, ""))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && valid) onConfirm();
            }}
            placeholder="grams"
            className="min-h-12 min-w-0 flex-1 rounded-md border border-input bg-transparent px-2 text-center font-mono text-lg tabular-nums"
          />
          <span className="shrink-0 text-sm text-muted-foreground">g</span>
        </div>
      </label>

      <div className="flex gap-1">
        {QUICK_STEPS.map((delta) => (
          <button
            key={delta}
            type="button"
            onClick={() => step(delta)}
            className="min-h-12 flex-1 rounded-md border border-border font-mono text-xs tabular-nums"
            style={{ touchAction: "manipulation" }}
          >
            {delta > 0 ? `+${delta}` : delta}
          </button>
        ))}
        {food.servingGrams && (
          <button
            type="button"
            onClick={() => onGramsChange(String(food.servingGrams))}
            className="min-h-12 flex-1 rounded-md border border-border text-xs"
            style={{ touchAction: "manipulation" }}
          >
            1 serv
          </button>
        )}
      </div>

      <p className="font-mono text-xs tabular-nums" style={{ color: preview ? "var(--on-target)" : "var(--muted-foreground)" }}>
        {preview
          ? `${Math.round(preview.kcal)} kcal · ${Math.round(preview.proteinG)}p · ${Math.round(preview.carbsG)}c · ${Math.round(preview.fatG)}f`
          : "Enter an amount to see the macros"}
      </p>

      <button
        type="button"
        disabled={busy || !valid}
        onClick={onConfirm}
        className="min-h-12 rounded-md bg-primary text-base font-medium text-primary-foreground disabled:opacity-50"
        style={{ touchAction: "manipulation" }}
      >
        {busy ? "Saving…" : confirmLabel}
      </button>
    </div>
  );
}

"use client";

import { useState } from "react";

export interface QuickMacrosValues {
  label: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  isEstimate: boolean;
}

/**
 * Macros typed straight in, with no Food behind them — the restaurant meal, the thing off a
 * friend's plate, the packet you didn't keep. Marked as an estimate by default, which keeps the
 * day out of the adaptive TDEE window rather than averaging a guess in as if it were weighed.
 */
export function QuickMacros({
  onSubmit,
  onCancel,
  busy = false,
}: {
  onSubmit: (values: QuickMacrosValues) => void;
  onCancel: () => void;
  busy?: boolean;
}) {
  const [label, setLabel] = useState("");
  const [kcal, setKcal] = useState("");
  const [proteinG, setProteinG] = useState("");
  const [carbsG, setCarbsG] = useState("");
  const [fatG, setFatG] = useState("");
  const [isEstimate, setIsEstimate] = useState(true);

  const kcalValue = Number(kcal);
  const valid = kcal.trim() !== "" && !Number.isNaN(kcalValue) && kcalValue > 0;

  // Macros imply a calorie count; showing it lets a typo stand out before it's saved.
  const impliedKcal = 4 * (Number(proteinG) || 0) + 4 * (Number(carbsG) || 0) + 9 * (Number(fatG) || 0);
  const mismatch = valid && impliedKcal > 0 && Math.abs(impliedKcal - kcalValue) > Math.max(75, kcalValue * 0.15);

  const numeric = (value: string, set: (v: string) => void, placeholder: string) => (
    <label className="flex min-w-0 flex-1 flex-col gap-1">
      <span className="text-xs text-muted-foreground">{placeholder}</span>
      <input
        inputMode="decimal"
        value={value}
        onChange={(e) => set(e.target.value.replace(/[^\d.]/g, ""))}
        className="min-h-12 w-full min-w-0 rounded-md border border-input bg-transparent px-1 text-center font-mono tabular-nums"
      />
    </label>
  );

  return (
    <div className="flex flex-col gap-3 rounded-md border p-3" style={{ borderColor: "var(--on-target)" }}>
      <div className="flex items-baseline justify-between">
        <p className="text-sm font-medium">Quick macros</p>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-12 text-xs text-muted-foreground"
          style={{ touchAction: "manipulation" }}
        >
          Back
        </button>
      </div>

      <input
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        placeholder="What was it? (optional)"
        className="min-h-12 rounded-md border border-input bg-transparent px-2"
      />

      <div className="flex gap-2">
        {numeric(kcal, setKcal, "kcal")}
        {numeric(proteinG, setProteinG, "protein")}
        {numeric(carbsG, setCarbsG, "carbs")}
        {numeric(fatG, setFatG, "fat")}
      </div>

      {mismatch && (
        <p className="text-xs" style={{ color: "var(--drift-amber)" }}>
          Those macros work out to about {Math.round(impliedKcal)} kcal, not {Math.round(kcalValue)}. Worth a second
          look — saving anyway is fine.
        </p>
      )}

      <button
        type="button"
        onClick={() => setIsEstimate((v) => !v)}
        className="flex min-h-12 items-center gap-2 rounded-md border border-border px-3 text-left text-xs"
        style={{ touchAction: "manipulation" }}
      >
        <span style={{ color: isEstimate ? "var(--drift-amber)" : "var(--on-target)" }}>
          {isEstimate ? "☑" : "☐"}
        </span>
        <span className="min-w-0 flex-1">
          It&apos;s an estimate
          <span className="block text-[10px] text-muted-foreground">
            Keeps this day out of the adaptive TDEE calculation
          </span>
        </span>
      </button>

      <button
        type="button"
        disabled={busy || !valid}
        onClick={() =>
          onSubmit({
            label: label.trim(),
            kcal: kcalValue,
            proteinG: Number(proteinG) || 0,
            carbsG: Number(carbsG) || 0,
            fatG: Number(fatG) || 0,
            isEstimate,
          })
        }
        className="min-h-12 rounded-md bg-primary text-base font-medium text-primary-foreground disabled:opacity-50"
        style={{ touchAction: "manipulation" }}
      >
        {busy ? "Saving…" : "Add"}
      </button>
    </div>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";

interface Period {
  id: string;
  effectiveFrom: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  note: string | null;
}

interface Suggestion {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  note: string;
}

export function TargetsManager({
  periods,
  suggestion,
  cycling,
}: {
  periods: Period[];
  suggestion: Suggestion;
  cycling: { training: { kcal: number; carbsG: number; fatG: number }; rest: { kcal: number; carbsG: number; fatG: number } } | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    kcal: String(suggestion.kcal),
    proteinG: String(suggestion.proteinG),
    carbsG: String(suggestion.carbsG),
    fatG: String(suggestion.fatG),
    effectiveFrom: format(new Date(), "yyyy-MM-dd"),
  });

  async function save(derive: boolean) {
    setBusy(true);
    try {
      await fetch("/api/targets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          derive
            ? { derive: true, effectiveFrom: form.effectiveFrom }
            : {
                effectiveFrom: form.effectiveFrom,
                kcal: Number(form.kcal),
                proteinG: Number(form.proteinG),
                carbsG: Number(form.carbsG),
                fatG: Number(form.fatG),
              }
        ),
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const current = periods[0];

  return (
    <div className="flex flex-col gap-4 p-4 pb-24">
      <div className="flex items-baseline justify-between">
        <h1 className="text-xl font-semibold">Macro targets</h1>
        <Link href="/food" className="text-sm underline underline-offset-2">
          Diary →
        </Link>
      </div>

      {current ? (
        <div className="rounded-md border border-border p-4">
          <p className="text-xs text-muted-foreground">Current, from {current.effectiveFrom}</p>
          <p className="font-mono text-3xl tabular-nums">{Math.round(current.kcal)} kcal</p>
          <p className="mt-1 font-mono text-sm text-muted-foreground tabular-nums">
            {Math.round(current.proteinG)}g protein · {Math.round(current.carbsG)}g carbs · {Math.round(current.fatG)}g fat
          </p>
          {cycling && (
            <div className="mt-3 border-t border-border pt-3">
              <p className="text-xs text-muted-foreground">
                With calorie cycling — same weekly total, shifted toward training days. Each day scores against its own
                target, so a rest day at the flat number is an overshoot.
              </p>
              <div className="mt-2 flex gap-4 font-mono text-sm tabular-nums">
                <span>
                  Training <span style={{ color: "var(--on-target)" }}>{Math.round(cycling.training.kcal)}</span>
                </span>
                <span>
                  Rest <span style={{ color: "var(--on-target)" }}>{Math.round(cycling.rest.kcal)}</span>
                </span>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-md border border-border p-4 text-sm text-muted-foreground">
          No target set yet. The suggestion below is derived from your latest weigh-in.
        </div>
      )}

      <div className="flex flex-col gap-2 rounded-md border border-border p-3">
        <p className="text-sm font-medium">Set a new target</p>
        <p className="text-xs text-muted-foreground">{suggestion.note}</p>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">Effective from</span>
          <input
            type="date"
            value={form.effectiveFrom}
            onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })}
            className="min-h-12 rounded-md border border-input bg-transparent px-2"
          />
        </label>
        <div className="flex gap-2">
          {(
            [
              ["kcal", "kcal"],
              ["proteinG", "protein"],
              ["carbsG", "carbs"],
              ["fatG", "fat"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-xs text-muted-foreground">{label}</span>
              <input
                inputMode="decimal"
                value={form[key]}
                onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                className="min-h-12 w-full min-w-0 rounded-md border border-input bg-transparent px-1 text-center font-mono tabular-nums"
              />
            </label>
          ))}
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void save(false)}
          className="min-h-12 rounded-md bg-primary text-sm font-medium text-primary-foreground disabled:opacity-50"
          style={{ touchAction: "manipulation" }}
        >
          {busy ? "Saving…" : "Save target"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void save(true)}
          className="min-h-12 rounded-md border border-border text-sm disabled:opacity-50"
          style={{ touchAction: "manipulation" }}
        >
          Recalculate from latest weigh-in
        </button>
      </div>

      {periods.length > 0 && (
        <div className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-muted-foreground">
            History — append-only, so past days keep the target they were logged against
          </h2>
          <ul className="flex flex-col gap-1 text-sm">
            {periods.map((p) => (
              <li key={p.id} className="flex justify-between border-b border-border py-1.5">
                <span className="text-muted-foreground">{p.effectiveFrom}</span>
                <span className="font-mono tabular-nums">
                  {Math.round(p.kcal)} kcal · {Math.round(p.proteinG)}p
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

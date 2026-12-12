"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format, parseISO } from "date-fns";

interface Run {
  id: string;
  date: string;
  type: string;
  distanceM: number;
  durationS: number;
  avgHr: number | null;
  rpe: number | null;
  shoes: string | null;
  paceSecPerKm: number | null;
  estKcal: number | null;
  wasSkipped: boolean;
  skipReason: string | null;
}

const RUN_TYPES = ["easy", "long", "tempo", "intervals", "recovery"] as const;
const SKIP_REASONS = ["Time", "Fatigue", "Illness", "Travel", "Motivation", "Injury"] as const;

function formatPace(secPerKm: number | null): string {
  if (!secPerKm) return "—";
  const minutes = Math.floor(secPerKm / 60);
  const seconds = Math.round(secPerKm % 60);
  return `${minutes}:${String(seconds).padStart(2, "0")}/km`;
}

export function RunsManager({
  runs,
  thisWeekKm,
  acwr,
  acwrBand,
  zone2,
}: {
  runs: Run[];
  thisWeekKm: number;
  acwr: number | null;
  acwrBand: "green" | "amber" | "red" | null;
  zone2: { low: number; high: number };
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [skipping, setSkipping] = useState(false);
  const [form, setForm] = useState({
    date: format(new Date(), "yyyy-MM-dd"),
    type: "easy" as (typeof RUN_TYPES)[number],
    km: "",
    minutes: "",
    avgHr: "",
    rpe: "",
    shoes: "",
  });

  async function save(skipReason?: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          skipReason
            ? { date: form.date, type: form.type, wasSkipped: true, skipReason }
            : {
                date: form.date,
                type: form.type,
                distanceM: Number(form.km) * 1000,
                durationS: Number(form.minutes) * 60,
                avgHr: form.avgHr ? Number(form.avgHr) : undefined,
                rpe: form.rpe ? Number(form.rpe) : undefined,
                shoes: form.shoes || undefined,
              }
        ),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to save run.");
      setForm({ ...form, km: "", minutes: "", avgHr: "", rpe: "" });
      setSkipping(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    await fetch(`/api/runs/${id}`, { method: "DELETE" });
    router.refresh();
  }

  const bandTone =
    acwrBand === "red" ? "var(--destructive)" : acwrBand === "amber" ? "var(--drift-amber)" : "var(--on-target)";

  return (
    <div className="flex flex-col gap-4 p-4 pb-24">
      <div className="flex items-baseline justify-between">
        <h1 className="text-xl font-semibold">Runs</h1>
        <Link href="/train" className="text-sm underline underline-offset-2">
          Train →
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-md border border-border p-3">
          <p className="text-xs text-muted-foreground">This week</p>
          <p className="font-mono text-xl tabular-nums">{thisWeekKm.toFixed(1)} km</p>
        </div>
        <div className="rounded-md border border-border p-3">
          <p className="text-xs text-muted-foreground">ACWR</p>
          <p className="font-mono text-xl tabular-nums" style={{ color: acwr !== null ? bandTone : undefined }}>
            {acwr !== null ? acwr.toFixed(2) : "—"}
          </p>
          <p className="text-[10px] text-muted-foreground">
            {acwr !== null ? "green 0.8-1.3 · amber to 1.5 · red above" : "needs a 4-week baseline"}
          </p>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Zone 2 is roughly {zone2.low}&ndash;{zone2.high} bpm. Target about 80% of running time in Z1&ndash;Z2 — the
        easy days being too hard is what wrecks the lifting.
      </p>

      <div className="flex flex-col gap-2 rounded-md border border-border p-3">
        <p className="text-sm font-medium">Log a run</p>
        <div className="flex gap-2">
          <input
            type="date"
            value={form.date}
            onChange={(e) => setForm({ ...form, date: e.target.value })}
            className="min-h-12 min-w-0 flex-1 rounded-md border border-input bg-transparent px-2"
          />
          <select
            value={form.type}
            onChange={(e) => setForm({ ...form, type: e.target.value as (typeof RUN_TYPES)[number] })}
            className="min-h-12 min-w-0 flex-1 rounded-md border border-input bg-transparent px-2"
          >
            {RUN_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        {!skipping && (
          <>
            <div className="flex gap-2">
              <label className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-xs text-muted-foreground">km</span>
                <input
                  inputMode="decimal"
                  value={form.km}
                  onChange={(e) => setForm({ ...form, km: e.target.value })}
                  className="min-h-12 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-center font-mono tabular-nums"
                />
              </label>
              <label className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-xs text-muted-foreground">minutes</span>
                <input
                  inputMode="decimal"
                  value={form.minutes}
                  onChange={(e) => setForm({ ...form, minutes: e.target.value })}
                  className="min-h-12 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-center font-mono tabular-nums"
                />
              </label>
              <label className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-xs text-muted-foreground">avg HR</span>
                <input
                  inputMode="numeric"
                  value={form.avgHr}
                  onChange={(e) => setForm({ ...form, avgHr: e.target.value })}
                  className="min-h-12 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-center font-mono tabular-nums"
                />
              </label>
              <label className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-xs text-muted-foreground">RPE</span>
                <input
                  inputMode="numeric"
                  value={form.rpe}
                  onChange={(e) => setForm({ ...form, rpe: e.target.value })}
                  className="min-h-12 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-center font-mono tabular-nums"
                />
              </label>
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy || !form.km || !form.minutes}
                onClick={() => void save()}
                className="min-h-12 flex-1 rounded-md bg-primary text-sm font-medium text-primary-foreground disabled:opacity-50"
                style={{ touchAction: "manipulation" }}
              >
                {busy ? "Saving…" : "Save run"}
              </button>
              <button
                type="button"
                onClick={() => setSkipping(true)}
                className="min-h-12 rounded-md border border-border px-3 text-sm"
                style={{ touchAction: "manipulation" }}
              >
                Skipped
              </button>
            </div>
          </>
        )}

        {skipping && (
          <>
            <p className="text-xs text-muted-foreground">Why was it skipped?</p>
            <div className="grid grid-cols-3 gap-2">
              {SKIP_REASONS.map((reason) => (
                <button
                  key={reason}
                  type="button"
                  disabled={busy}
                  onClick={() => void save(reason)}
                  className="min-h-12 rounded-md border border-border text-xs disabled:opacity-50"
                  style={{ touchAction: "manipulation" }}
                >
                  {reason}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setSkipping(false)}
              className="min-h-12 text-xs text-muted-foreground"
              style={{ touchAction: "manipulation" }}
            >
              Cancel
            </button>
          </>
        )}
      </div>

      <ul className="flex flex-col gap-2">
        {runs.map((run) => (
          <li key={run.id} className="flex items-center gap-2 rounded-md border border-border p-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm">
                {format(parseISO(run.date), "EEE d MMM")}
                <span className="ml-2 text-xs text-muted-foreground">{run.type}</span>
                {run.wasSkipped && (
                  <span className="ml-2 text-xs" style={{ color: "var(--drift-amber)" }}>
                    skipped · {run.skipReason}
                  </span>
                )}
              </p>
              {!run.wasSkipped && (
                <p className="font-mono text-xs text-muted-foreground tabular-nums">
                  {(run.distanceM / 1000).toFixed(1)} km · {formatPace(run.paceSecPerKm)} ·{" "}
                  {Math.round(run.durationS / 60)} min
                  {run.avgHr ? ` · ${run.avgHr} bpm` : ""}
                  {run.estKcal ? ` · ~${Math.round(run.estKcal)} kcal` : ""}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void remove(run.id)}
              className="min-h-12 rounded-md px-2 text-xs text-muted-foreground"
              style={{ touchAction: "manipulation" }}
            >
              Delete
            </button>
          </li>
        ))}
        {runs.length === 0 && (
          <li className="text-sm text-muted-foreground">
            No runs logged yet. Wednesday and Sunday are the safe windows — a rest day sits between them and the next
            lower session.
          </li>
        )}
      </ul>
    </div>
  );
}

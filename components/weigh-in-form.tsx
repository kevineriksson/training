"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { format } from "date-fns";
import { Check } from "lucide-react";
import { parseWeight } from "@/lib/parse-weight";

interface Entry {
  date: string;
  weightKg: number;
}

export function WeighInForm({ recent }: { recent: Entry[] }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const today = format(new Date(), "yyyy-MM-dd");
  // What was saved from this screen, shown straight away rather than after the page re-renders.
  const [saved, setSaved] = useState<Entry | null>(null);
  const todays = saved?.date === today ? saved : (recent.find((e) => e.date === today) ?? null);

  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState(today);
  const [weightKg, setWeightKg] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState<Entry | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parseWeight(weightKg);
    if (parsed === null) {
      setError("Enter a weight in kg, e.g. 82.4");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/weigh-ins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, weightKg: parsed }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Failed to log weigh-in.");
      const entry = { date, weightKg: parsed };
      setSaved(entry);
      setJustSaved(entry);
      setWeightKg("");
      setDate(today);
      setEditing(false);
      // Trend line, history and the Today tab catch up in the background.
      startTransition(() => router.refresh());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (todays && !editing) {
    return (
      <div className="flex flex-col gap-3 rounded-md border p-4" style={{ borderColor: "var(--on-target)" }}>
        <div className="flex items-center gap-3">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
            style={{ backgroundColor: "var(--on-target)", color: "var(--background)" }}
          >
            <Check className="h-6 w-6" strokeWidth={3} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">Today&apos;s weigh-in logged</p>
            <p className="font-mono text-2xl tabular-nums">{todays.weightKg.toFixed(1)} kg</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditing(true);
              setJustSaved(null);
              setWeightKg(String(todays.weightKg));
            }}
            className="min-h-11 rounded-md border border-border px-3 text-sm"
            style={{ touchAction: "manipulation" }}
          >
            Change
          </button>
        </div>
        <p className="text-xs text-muted-foreground">
          See you tomorrow morning. Trend weight only moves part of the way toward each weigh-in, so a single day
          shifts it a little.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3 rounded-md border border-border p-4">
      <h2 className="font-medium">{editing ? "Change weigh-in" : "Log weigh-in"}</h2>
      {justSaved && justSaved.date !== today && (
        <p className="text-sm" style={{ color: "var(--on-target)" }}>
          ✓ Saved {justSaved.weightKg.toFixed(1)} kg for {justSaved.date}
        </p>
      )}
      <div className="flex gap-3">
        <label className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-xs text-muted-foreground">Date</span>
          <input
            type="date"
            value={date}
            max={today}
            onChange={(e) => setDate(e.target.value)}
            className="min-h-12 w-full min-w-0 rounded-md border border-input bg-transparent px-2"
          />
        </label>
        <label className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-xs text-muted-foreground">Weight (kg)</span>
          <input
            inputMode="decimal"
            placeholder="82.0"
            value={weightKg}
            onChange={(e) => setWeightKg(e.target.value)}
            className="min-h-12 w-full min-w-0 rounded-md border border-input bg-transparent px-2 font-mono tabular-nums"
          />
        </label>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        {editing && (
          <button
            type="button"
            onClick={() => {
              setEditing(false);
              setError(null);
            }}
            className="min-h-12 rounded-md border border-border px-4 text-base"
            style={{ touchAction: "manipulation" }}
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={busy}
          className="min-h-12 flex-1 rounded-md bg-primary px-4 text-base font-medium text-primary-foreground disabled:opacity-50"
          style={{ touchAction: "manipulation" }}
        >
          {busy ? "Saving…" : "Save weigh-in"}
        </button>
      </div>
    </form>
  );
}

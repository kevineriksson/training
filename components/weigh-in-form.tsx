"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { format } from "date-fns";

export function WeighInForm() {
  const router = useRouter();
  const [date, setDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [weightKg, setWeightKg] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = Number(weightKg);
    if (!weightKg || Number.isNaN(parsed)) {
      setError("Enter a weight.");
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
      if (!res.ok) throw new Error((await res.json()).error ?? "Failed to log weigh-in.");
      setWeightKg("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3 rounded-md border border-border p-4">
      <h2 className="font-medium">Log weigh-in</h2>
      <div className="flex gap-3">
        <label className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-xs text-muted-foreground">Date</span>
          <input
            type="date"
            value={date}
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
      <button
        type="submit"
        disabled={busy}
        className="min-h-12 rounded-md bg-primary px-4 text-base font-medium text-primary-foreground disabled:opacity-50"
        style={{ touchAction: "manipulation" }}
      >
        {busy ? "Saving…" : "Save weigh-in"}
      </button>
    </form>
  );
}

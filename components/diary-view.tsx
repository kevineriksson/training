"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { addDays, format, parseISO } from "date-fns";
import { MacroBars } from "@/components/macro-bars";
import { AmountEntry } from "@/components/amount-entry";
import { QuickMacros, type QuickMacrosValues } from "@/components/quick-macros";
import { proteinPacing, type Macros } from "@/lib/nutrition";

const SLOTS = [
  { key: "breakfast", label: "Breakfast" },
  { key: "lunch", label: "Lunch" },
  { key: "dinner", label: "Dinner" },
  { key: "snack1", label: "Snack 1" },
  { key: "snack2", label: "Snack 2" },
  { key: "preWorkout", label: "Pre-workout" },
  { key: "postWorkout", label: "Post-workout" },
] as const;

interface Entry {
  id: string;
  slot: string;
  grams: number;
  foodId: string | null;
  foodName: string;
  macros: Macros;
  isEstimate: boolean;
}

interface FoodResult {
  id: string;
  name: string;
  brand: string | null;
  servingGrams: number | null;
  servingLabel: string | null;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  isFavourite: boolean;
  useCount: number;
}

export function DiaryView({
  date,
  entries,
  totals,
  target,
  dayType,
}: {
  date: string;
  entries: Entry[];
  totals: Macros;
  target: { kcal: number; proteinG: number; carbsG: number; fatG: number } | null;
  dayType: "training" | "rest";
}) {
  const router = useRouter();
  const [openSlot, setOpenSlot] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<FoodResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Chosen food waiting on a gram amount — nothing is logged until the amount is confirmed.
  const [pending, setPending] = useState<FoodResult | null>(null);
  const [grams, setGrams] = useState("");
  const [quickOpen, setQuickOpen] = useState(false);

  const pacing = proteinPacing(
    SLOTS.map((slot) =>
      entries.filter((e) => e.slot === slot.key).reduce((sum, e) => sum + e.macros.proteinG, 0)
    )
  );

  async function loadFoods(value: string) {
    setQuery(value);
    const res = await fetch(`/api/foods?q=${encodeURIComponent(value)}`);
    const data = await res.json();
    setResults((data.foods ?? []).slice(0, 15));
  }

  function openPicker(slot: string) {
    setOpenSlot(slot);
    setMessage(null);
    setPending(null);
    setQuickOpen(false);
    setGrams("");
    void loadFoods("");
  }

  async function logQuickMacros(values: QuickMacrosValues) {
    setBusy(true);
    try {
      const res = await fetch("/api/diary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, slot: openSlot, ...values }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Failed to log.");
      setQuickOpen(false);
      setOpenSlot(null);
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  /** Picking a food opens the amount step. The serving size is offered as a starting point,
   * never silently logged — how much you actually ate is the whole point of the entry. */
  function choose(food: FoodResult) {
    setPending(food);
    setGrams(food.servingGrams ? String(food.servingGrams) : "");
    setMessage(null);
  }

  async function logPending() {
    if (!pending) return;
    const amount = Number(grams);
    if (!grams.trim() || Number.isNaN(amount) || amount <= 0) {
      setMessage("Enter how many grams you ate.");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/diary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, slot: openSlot, foodId: pending.id, grams: amount }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Failed to log.");
      setPending(null);
      setGrams("");
      setOpenSlot(null);
      setQuery("");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function removeEntry(id: string) {
    await fetch(`/api/diary/${id}`, { method: "DELETE" });
    router.refresh();
  }

  async function copyDay(fromDate: string) {
    setBusy(true);
    try {
      const res = await fetch("/api/diary/copy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fromDate, toDate: date }),
      });
      const data = await res.json();
      setMessage(res.ok ? `Copied ${data.copied} ${data.copied === 1 ? "entry" : "entries"}.` : data.error);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const yesterday = format(addDays(parseISO(date), -1), "yyyy-MM-dd");

  return (
    <div className="flex flex-col gap-4 p-4 pb-40">
      <div className="flex items-center justify-between">
        <Link
          href={`/food?date=${format(addDays(parseISO(date), -1), "yyyy-MM-dd")}`}
          className="min-h-12 rounded-md border border-border px-3 py-2 text-sm"
          style={{ touchAction: "manipulation" }}
        >
          ←
        </Link>
        <div className="text-center">
          <h1 className="text-lg font-semibold">{format(parseISO(date), "EEE d MMM")}</h1>
          <p className="text-xs text-muted-foreground">{dayType === "training" ? "Training day" : "Rest day"}</p>
        </div>
        <Link
          href={`/food?date=${format(addDays(parseISO(date), 1), "yyyy-MM-dd")}`}
          className="min-h-12 rounded-md border border-border px-3 py-2 text-sm"
          style={{ touchAction: "manipulation" }}
        >
          →
        </Link>
      </div>

      <MacroBars consumed={totals} target={target} dayType={dayType} />

      {pacing.isFrontLoaded && (
        <p className="rounded-md border p-2 text-xs" style={{ borderColor: "var(--drift-amber)", color: "var(--drift-amber)" }}>
          {Math.round(pacing.largestMealShare * 100)}% of today&apos;s protein is in one meal. Four feedings of
          40&ndash;50g absorbs better.
        </p>
      )}

      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void copyDay(yesterday)}
          className="min-h-12 flex-1 rounded-md border border-border text-sm disabled:opacity-50"
          style={{ touchAction: "manipulation" }}
        >
          Copy yesterday
        </button>
        <Link
          href="/food/foods"
          className="flex min-h-12 flex-1 items-center justify-center rounded-md border border-border text-sm"
          style={{ touchAction: "manipulation" }}
        >
          Foods
        </Link>
        <Link
          href="/food/plan"
          className="flex min-h-12 flex-1 items-center justify-center rounded-md border border-border text-sm"
          style={{ touchAction: "manipulation" }}
        >
          Plan
        </Link>
      </div>

      {message && <p className="text-xs text-muted-foreground">{message}</p>}

      {SLOTS.map((slot) => {
        const slotEntries = entries.filter((e) => e.slot === slot.key);
        const slotKcal = slotEntries.reduce((sum, e) => sum + e.macros.kcal, 0);
        if (slotEntries.length === 0 && openSlot !== slot.key) {
          return (
            <button
              key={slot.key}
              type="button"
              onClick={() => openPicker(slot.key)}
              className="flex min-h-12 items-center justify-between rounded-md border border-dashed border-border px-3 text-sm text-muted-foreground"
              style={{ touchAction: "manipulation" }}
            >
              <span>{slot.label}</span>
              <span>+</span>
            </button>
          );
        }

        return (
          <div key={slot.key} className="rounded-md border border-border p-3">
            <div className="flex items-baseline justify-between">
              <p className="text-sm font-medium">{slot.label}</p>
              <p className="font-mono text-xs text-muted-foreground tabular-nums">{Math.round(slotKcal)} kcal</p>
            </div>

            <ul className="mt-2 flex flex-col gap-1">
              {slotEntries.map((entry) => (
                <li key={entry.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">
                    {entry.foodName}
                    {entry.grams > 0 && <span className="text-muted-foreground"> · {Math.round(entry.grams)}g</span>}
                    {entry.isEstimate && (
                      <span className="ml-1 text-[10px]" style={{ color: "var(--drift-amber)" }} title="Estimate">
                        ~est
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-xs tabular-nums">{Math.round(entry.macros.kcal)}</span>
                  <span className="font-mono text-xs tabular-nums" style={{ color: "var(--on-target)" }}>
                    {Math.round(entry.macros.proteinG)}p
                  </span>
                  <button
                    type="button"
                    onClick={() => void removeEntry(entry.id)}
                    className="min-h-8 min-w-8 rounded text-xs text-muted-foreground"
                    style={{ touchAction: "manipulation" }}
                    aria-label={`Remove ${entry.foodName}`}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>

            {openSlot === slot.key ? (
              <div className="mt-3 flex flex-col gap-2">
                {pending ? (
                  <AmountEntry
                    food={pending}
                    grams={grams}
                    onGramsChange={setGrams}
                    onConfirm={() => void logPending()}
                    onBack={() => {
                      setPending(null);
                      setMessage(null);
                    }}
                    busy={busy}
                  />
                ) : quickOpen ? (
                  <QuickMacros
                    onSubmit={(values) => void logQuickMacros(values)}
                    onCancel={() => setQuickOpen(false)}
                    busy={busy}
                  />
                ) : (
                  <>
                    <input
                      value={query}
                      onChange={(e) => void loadFoods(e.target.value)}
                      placeholder="Search foods…"
                      className="min-h-12 w-full rounded-md border border-input bg-transparent px-2"
                    />
                    <button
                      type="button"
                      onClick={() => setQuickOpen(true)}
                      className="min-h-12 rounded-md border border-dashed border-border text-xs"
                      style={{ touchAction: "manipulation" }}
                    >
                      + Quick macros (no food needed)
                    </button>
                    <ul className="flex flex-col gap-1">
                      {results.map((food) => (
                        <li key={food.id}>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => choose(food)}
                            className="flex w-full items-center justify-between gap-2 rounded-md border border-border p-2 text-left disabled:opacity-50"
                            style={{ touchAction: "manipulation" }}
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm">
                                {food.isFavourite && "★ "}
                                {food.name}
                              </span>
                              <span className="block truncate text-xs text-muted-foreground">
                                {Math.round(food.kcalPer100g)} kcal · {Math.round(food.proteinPer100g)}g protein / 100g
                                {food.useCount > 0 ? ` · used ${food.useCount}×` : ""}
                              </span>
                            </span>
                            <span className="text-lg">›</span>
                          </button>
                        </li>
                      ))}
                      {results.length === 0 && (
                        <li className="text-xs text-muted-foreground">
                          No foods yet.{" "}
                          <Link href="/food/foods" className="underline underline-offset-2">
                            Add one
                          </Link>
                          .
                        </li>
                      )}
                    </ul>
                    <button
                      type="button"
                      onClick={() => setOpenSlot(null)}
                      className="min-h-12 text-xs text-muted-foreground"
                      style={{ touchAction: "manipulation" }}
                    >
                      Done
                    </button>
                  </>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => openPicker(slot.key)}
                className="mt-2 min-h-12 text-xs underline underline-offset-2"
                style={{ touchAction: "manipulation" }}
              >
                + Add to {slot.label.toLowerCase()}
              </button>
            )}
          </div>
        );
      })}

      {/* Running totals pinned above the tab bar so they're always answerable at a glance. */}
      <div
        className="fixed inset-x-0 bottom-16 z-40 mx-auto flex max-w-md items-center justify-between border-t border-border bg-background/95 px-4 py-2 backdrop-blur"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <span className="font-mono text-sm tabular-nums">{Math.round(totals.kcal)} kcal</span>
        <span className="font-mono text-sm tabular-nums" style={{ color: "var(--on-target)" }}>
          {Math.round(totals.proteinG)}g P
        </span>
        <span className="font-mono text-xs text-muted-foreground tabular-nums">{Math.round(totals.carbsG)}g C</span>
        <span className="font-mono text-xs text-muted-foreground tabular-nums">{Math.round(totals.fatG)}g F</span>
      </div>
    </div>
  );
}

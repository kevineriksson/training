"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format, parseISO } from "date-fns";
import { AmountEntry } from "@/components/amount-entry";

const SLOTS = [
  { key: "breakfast", label: "Breakfast" },
  { key: "lunch", label: "Lunch" },
  { key: "dinner", label: "Dinner" },
  { key: "snack1", label: "Snack 1" },
  { key: "snack2", label: "Snack 2" },
  { key: "preWorkout", label: "Pre" },
  { key: "postWorkout", label: "Post" },
] as const;

interface PlannedMeal {
  id: string;
  slot: string;
  label: string;
  kcal: number;
  proteinG: number;
}

interface Day {
  dayOfWeek: number;
  date: string;
  dayType: "training" | "rest";
  target: { kcal: number; proteinG: number; carbsG: number; fatG: number } | null;
  planned: { kcal: number; proteinG: number; carbsG: number; fatG: number };
  meals: PlannedMeal[];
}

interface DiffRow {
  date: string;
  hasPlan: boolean;
  hasActual: boolean;
  plannedKcal: number;
  actualKcal: number;
  plannedProteinG: number;
  actualProteinG: number;
  compliancePct: number;
}

interface FoodOption {
  id: string;
  name: string;
  servingGrams: number | null;
  servingLabel: string | null;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  isFavourite: boolean;
}

interface ShoppingItem {
  id: string;
  name: string;
  totalGrams: number;
  aisle: string | null;
  isChecked: boolean;
}

type Tab = "plan" | "diff" | "shopping";

export function WeekPlanner({
  weekStartDate,
  previousWeekStart,
  days,
  diff,
  foods,
  shoppingItems,
}: {
  weekStartDate: string;
  previousWeekStart: string;
  days: Day[];
  diff: DiffRow[];
  foods: FoodOption[];
  shoppingItems: ShoppingItem[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("plan");
  const [openCell, setOpenCell] = useState<{ dayOfWeek: number; slot: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Planned amounts are entered the same way as diary amounts — never assumed.
  const [pending, setPending] = useState<FoodOption | null>(null);
  const [grams, setGrams] = useState("");

  function choose(food: FoodOption) {
    setPending(food);
    setGrams(food.servingGrams ? String(food.servingGrams) : "");
  }

  async function addPendingMeal() {
    if (!openCell || !pending) return;
    const amount = Number(grams);
    if (!grams.trim() || Number.isNaN(amount) || amount <= 0) {
      setMessage("Enter how many grams to plan.");
      return;
    }

    setBusy(true);
    try {
      await fetch("/api/meal-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weekStartDate,
          dayOfWeek: openCell.dayOfWeek,
          slot: openCell.slot,
          foodId: pending.id,
          grams: amount,
        }),
      });
      setPending(null);
      setGrams("");
      setOpenCell(null);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function removeMeal(id: string) {
    await fetch(`/api/meal-plan?id=${id}`, { method: "DELETE" });
    router.refresh();
  }

  async function duplicateLastWeek() {
    setBusy(true);
    try {
      const res = await fetch("/api/meal-plan", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fromWeekStart: previousWeekStart, toWeekStart: weekStartDate }),
      });
      const data = await res.json();
      setMessage(data.message ?? `Copied ${data.copied} planned meals from last week.`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function applyDayToDiary(date: string) {
    setBusy(true);
    try {
      const res = await fetch("/api/meal-plan", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date }),
      });
      const data = await res.json();
      setMessage(data.message ?? `Logged ${data.applied} planned meals to ${date}.`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function rebuildShoppingList() {
    setBusy(true);
    try {
      await fetch("/api/meal-plan/shopping-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weekStartDate }),
      });
      setTab("shopping");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function toggleItem(item: ShoppingItem) {
    await fetch("/api/meal-plan/shopping-list", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, isChecked: !item.isChecked }),
    });
    router.refresh();
  }

  function shoppingListAsText() {
    const byAisle = new Map<string, ShoppingItem[]>();
    for (const item of shoppingItems) {
      const aisle = item.aisle ?? "Other";
      byAisle.set(aisle, [...(byAisle.get(aisle) ?? []), item]);
    }
    return [...byAisle.entries()]
      .map(([aisle, items]) => `${aisle}\n${items.map((i) => `- ${i.name} ${Math.round(i.totalGrams)}g`).join("\n")}`)
      .join("\n\n");
  }

  const aisles = [...new Set(shoppingItems.map((i) => i.aisle ?? "Other"))].sort();

  return (
    <div className="flex flex-col gap-4 p-4 pb-24">
      <div className="flex items-baseline justify-between">
        <div>
          <h1 className="text-lg font-semibold">Week of {format(parseISO(weekStartDate), "d MMM")}</h1>
          <p className="text-xs text-muted-foreground">Monday-first</p>
        </div>
        <Link href="/food" className="text-sm underline underline-offset-2">
          Diary →
        </Link>
      </div>

      <div className="flex gap-1">
        {(
          [
            ["plan", "Plan"],
            ["diff", "Planned vs actual"],
            ["shopping", "Shopping"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className="min-h-12 flex-1 rounded-md border text-xs"
            style={{
              touchAction: "manipulation",
              borderColor: tab === key ? "var(--on-target)" : "var(--border)",
              color: tab === key ? "var(--on-target)" : "var(--muted-foreground)",
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {message && <p className="text-xs text-muted-foreground">{message}</p>}

      {tab === "plan" && (
        <>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void duplicateLastWeek()}
              className="min-h-12 flex-1 rounded-md border border-border text-xs disabled:opacity-50"
              style={{ touchAction: "manipulation" }}
            >
              Duplicate last week
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void rebuildShoppingList()}
              className="min-h-12 flex-1 rounded-md border border-border text-xs disabled:opacity-50"
              style={{ touchAction: "manipulation" }}
            >
              Build shopping list
            </button>
          </div>

          {days.map((day) => {
            const target = day.target;
            const overshoot = target ? day.planned.kcal - target.kcal : 0;
            const withinTolerance = Math.abs(overshoot) <= 150;
            const colour = !target || day.meals.length === 0
              ? "var(--muted-foreground)"
              : withinTolerance
                ? "var(--on-target)"
                : "var(--drift-amber)";

            return (
              <div key={day.dayOfWeek} className="rounded-md border border-border p-3">
                <div className="flex items-baseline justify-between">
                  <p className="text-sm font-medium">
                    {format(parseISO(day.date), "EEE d")}
                    <span className="ml-2 text-xs text-muted-foreground">
                      {day.dayType === "training" ? "training" : "rest"}
                    </span>
                  </p>
                  <p className="font-mono text-xs tabular-nums" style={{ color: colour }}>
                    {Math.round(day.planned.kcal)}
                    {target ? ` / ${Math.round(target.kcal)}` : ""} kcal
                  </p>
                </div>
                <p className="font-mono text-[10px] text-muted-foreground tabular-nums">
                  {Math.round(day.planned.proteinG)}p · {Math.round(day.planned.carbsG)}c · {Math.round(day.planned.fatG)}f
                  {target ? ` · target ${Math.round(target.proteinG)}p` : ""}
                </p>

                <div className="mt-2 flex flex-col gap-1">
                  {SLOTS.map((slot) => {
                    const meals = day.meals.filter((m) => m.slot === slot.key);
                    const isOpen = openCell?.dayOfWeek === day.dayOfWeek && openCell.slot === slot.key;
                    return (
                      <div key={slot.key} className="flex flex-col gap-1">
                        <div className="flex items-center gap-2">
                          <span className="w-16 shrink-0 text-[10px] text-muted-foreground">{slot.label}</span>
                          <div className="min-w-0 flex-1">
                            {meals.length === 0 ? (
                              <span className="text-[10px] text-muted-foreground">—</span>
                            ) : (
                              meals.map((meal) => (
                                <div key={meal.id} className="flex items-center justify-between gap-1">
                                  <span className="min-w-0 flex-1 truncate text-xs">{meal.label}</span>
                                  <span className="font-mono text-[10px] tabular-nums">{Math.round(meal.kcal)}</span>
                                  <button
                                    type="button"
                                    onClick={() => void removeMeal(meal.id)}
                                    className="min-h-8 min-w-8 text-xs text-muted-foreground"
                                    style={{ touchAction: "manipulation" }}
                                    aria-label={`Remove ${meal.label}`}
                                  >
                                    ×
                                  </button>
                                </div>
                              ))
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setOpenCell(isOpen ? null : { dayOfWeek: day.dayOfWeek, slot: slot.key })}
                            className="min-h-8 min-w-8 shrink-0 rounded border border-border text-xs"
                            style={{ touchAction: "manipulation" }}
                          >
                            +
                          </button>
                        </div>

                        {isOpen && (
                          <div className="ml-16">
                            {pending ? (
                              <AmountEntry
                                food={pending}
                                grams={grams}
                                onGramsChange={setGrams}
                                onConfirm={() => void addPendingMeal()}
                                onBack={() => setPending(null)}
                                busy={busy}
                                confirmLabel="Add to plan"
                              />
                            ) : (
                              <ul className="flex flex-col gap-1">
                                {foods.slice(0, 12).map((food) => (
                                  <li key={food.id}>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => choose(food)}
                                      className="w-full rounded border border-border p-1.5 text-left text-xs disabled:opacity-50"
                                      style={{ touchAction: "manipulation" }}
                                    >
                                      {food.isFavourite && "★ "}
                                      {food.name}
                                      <span className="text-muted-foreground">
                                        {" "}
                                        · {Math.round(food.kcalPer100g)} kcal/100g
                                      </span>
                                    </button>
                                  </li>
                                ))}
                                {foods.length === 0 && (
                                  <li className="text-xs text-muted-foreground">
                                    <Link href="/food/foods" className="underline underline-offset-2">
                                      Add foods first
                                    </Link>
                                  </li>
                                )}
                              </ul>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {day.meals.length > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void applyDayToDiary(day.date)}
                    className="mt-2 min-h-12 text-xs underline underline-offset-2 disabled:opacity-50"
                    style={{ touchAction: "manipulation" }}
                  >
                    Log this day to the diary
                  </button>
                )}
              </div>
            );
          })}
        </>
      )}

      {tab === "diff" && (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">
            A plan you never compare against is decoration. Compliance penalises overshooting as much as undershooting.
          </p>
          {diff.map((row) => (
            <div key={row.date} className="rounded-md border border-border p-3">
              <div className="flex items-baseline justify-between">
                <p className="text-sm font-medium">{format(parseISO(row.date), "EEE d MMM")}</p>
                {row.hasPlan || row.hasActual ? (
                  <p
                    className="font-mono text-sm tabular-nums"
                    style={{ color: row.compliancePct >= 85 ? "var(--on-target)" : "var(--drift-amber)" }}
                  >
                    {Math.round(row.compliancePct)}%
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">nothing planned or logged</p>
                )}
              </div>
              {(row.hasPlan || row.hasActual) && (
                <div className="mt-2 grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                  <span className="text-muted-foreground">planned</span>
                  <span>{Math.round(row.plannedKcal)} kcal</span>
                  <span>{Math.round(row.plannedProteinG)}p</span>
                  <span className="text-muted-foreground">actual</span>
                  <span>{Math.round(row.actualKcal)} kcal</span>
                  <span>{Math.round(row.actualProteinG)}p</span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === "shopping" && (
        <div className="flex flex-col gap-3">
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void rebuildShoppingList()}
              className="min-h-12 flex-1 rounded-md border border-border text-xs disabled:opacity-50"
              style={{ touchAction: "manipulation" }}
            >
              Rebuild from plan
            </button>
            <button
              type="button"
              disabled={shoppingItems.length === 0}
              onClick={() => void navigator.clipboard?.writeText(shoppingListAsText())}
              className="min-h-12 flex-1 rounded-md border border-border text-xs disabled:opacity-50"
              style={{ touchAction: "manipulation" }}
            >
              Copy as text
            </button>
          </div>

          {shoppingItems.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No list yet. Plan some meals, then build the list — it aggregates total grams per food across the week.
            </p>
          )}

          {aisles.map((aisle) => (
            <div key={aisle}>
              <p className="text-xs font-medium text-muted-foreground">{aisle}</p>
              <ul className="mt-1 flex flex-col gap-1">
                {shoppingItems
                  .filter((i) => (i.aisle ?? "Other") === aisle)
                  .map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => void toggleItem(item)}
                        className="flex min-h-12 w-full items-center gap-3 rounded-md border border-border px-3 text-left"
                        style={{ touchAction: "manipulation" }}
                      >
                        <span style={{ color: item.isChecked ? "var(--on-target)" : "var(--muted-foreground)" }}>
                          {item.isChecked ? "☑" : "☐"}
                        </span>
                        <span
                          className={`min-w-0 flex-1 truncate text-sm ${item.isChecked ? "text-muted-foreground line-through" : ""}`}
                        >
                          {item.name}
                        </span>
                        <span className="font-mono text-xs tabular-nums">{Math.round(item.totalGrams)}g</span>
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

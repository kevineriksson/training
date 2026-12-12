"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export interface FoodRow {
  id: string;
  name: string;
  brand: string | null;
  servingLabel: string | null;
  servingGrams: number | null;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  fiberPer100g: number | null;
  isFavourite: boolean;
  useCount: number;
}

const EMPTY = {
  name: "",
  brand: "",
  servingLabel: "",
  servingGrams: "",
  kcalPer100g: "",
  proteinPer100g: "",
  carbsPer100g: "",
  fatPer100g: "",
  fiberPer100g: "",
};

export function FoodsManager({ initialFoods, totalCount }: { initialFoods: FoodRow[]; totalCount: number }) {
  const router = useRouter();
  const [form, setForm] = useState({ ...EMPTY });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [searchResults, setSearchResults] = useState<FoodRow[] | null>(null);

  /** Searching goes to the server rather than filtering in memory — the library is far too big
   * to ship to a phone just so it can be filtered there. */
  async function search(value: string) {
    setFilter(value);
    if (value.trim().length < 2) {
      setSearchResults(null);
      return;
    }
    const res = await fetch(`/api/foods?q=${encodeURIComponent(value)}`);
    const data = await res.json();
    setSearchResults((data.foods ?? []).slice(0, 50));
  }

  const visible = searchResults ?? initialFoods;

  function startEdit(food: FoodRow) {
    setEditingId(food.id);
    setError(null);
    setForm({
      name: food.name,
      brand: food.brand ?? "",
      servingLabel: food.servingLabel ?? "",
      servingGrams: food.servingGrams?.toString() ?? "",
      kcalPer100g: food.kcalPer100g.toString(),
      proteinPer100g: food.proteinPer100g.toString(),
      carbsPer100g: food.carbsPer100g.toString(),
      fatPer100g: food.fatPer100g.toString(),
      fiberPer100g: food.fiberPer100g?.toString() ?? "",
    });
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/foods", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingId ?? undefined,
          name: form.name,
          brand: form.brand || undefined,
          servingLabel: form.servingLabel || undefined,
          servingGrams: form.servingGrams ? Number(form.servingGrams) : undefined,
          kcalPer100g: Number(form.kcalPer100g),
          proteinPer100g: Number(form.proteinPer100g),
          carbsPer100g: Number(form.carbsPer100g),
          fatPer100g: Number(form.fatPer100g),
          fiberPer100g: form.fiberPer100g ? Number(form.fiberPer100g) : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to save.");
      setForm({ ...EMPTY });
      setEditingId(null);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function toggleFavourite(food: FoodRow) {
    await fetch("/api/foods", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...food, isFavourite: !food.isFavourite }),
    });
    router.refresh();
  }

  async function remove(food: FoodRow) {
    const res = await fetch(`/api/foods?id=${food.id}`, { method: "DELETE" });
    if (!res.ok) setError((await res.json()).error);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4 p-4 pb-24">
      <div className="flex items-baseline justify-between">
        <h1 className="text-xl font-semibold">Foods</h1>
        <Link href="/food" className="text-sm underline underline-offset-2">
          Diary →
        </Link>
      </div>

      <div className="flex flex-col gap-2 rounded-md border border-border p-3">
        <p className="text-sm font-medium">{editingId ? "Edit food" : "Add a food"}</p>
        <input
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          placeholder="Name"
          className="min-h-12 rounded-md border border-input bg-transparent px-2"
        />
        <div className="flex gap-2">
          <input
            value={form.brand}
            onChange={(e) => setForm({ ...form, brand: e.target.value })}
            placeholder="Brand (optional)"
            className="min-h-12 min-w-0 flex-1 rounded-md border border-input bg-transparent px-2"
          />
          <input
            inputMode="decimal"
            value={form.servingGrams}
            onChange={(e) => setForm({ ...form, servingGrams: e.target.value })}
            placeholder="Serving g"
            className="min-h-12 min-w-0 flex-1 rounded-md border border-input bg-transparent px-2 font-mono tabular-nums"
          />
        </div>
        <p className="text-xs text-muted-foreground">Per 100g</p>
        <div className="flex gap-2">
          {(
            [
              ["kcalPer100g", "kcal"],
              ["proteinPer100g", "protein"],
              ["carbsPer100g", "carbs"],
              ["fatPer100g", "fat"],
            ] as const
          ).map(([key, label]) => (
            <input
              key={key}
              inputMode="decimal"
              value={form[key]}
              onChange={(e) => setForm({ ...form, [key]: e.target.value })}
              placeholder={label}
              className="min-h-12 min-w-0 flex-1 rounded-md border border-input bg-transparent px-1 text-center font-mono tabular-nums"
            />
          ))}
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex gap-2">
          <button
            type="button"
            disabled={busy || !form.name}
            onClick={() => void save()}
            className="min-h-12 flex-1 rounded-md bg-primary text-sm font-medium text-primary-foreground disabled:opacity-50"
            style={{ touchAction: "manipulation" }}
          >
            {busy ? "Saving…" : editingId ? "Save changes" : "Add food"}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setForm({ ...EMPTY });
              }}
              className="min-h-12 rounded-md border border-border px-3 text-sm"
              style={{ touchAction: "manipulation" }}
            >
              Cancel
            </button>
          )}
        </div>
      </div>

      <input
        value={filter}
        onChange={(e) => void search(e.target.value)}
        placeholder={`Search ${totalCount.toLocaleString()} foods…`}
        className="min-h-12 rounded-md border border-input bg-transparent px-2"
      />
      <p className="-mt-2 text-xs text-muted-foreground">
        {searchResults
          ? `${searchResults.length} match${searchResults.length === 1 ? "" : "es"}`
          : "Showing favourites and foods you've logged. Search to reach the rest."}
      </p>

      <ul className="flex flex-col gap-2">
        {visible.map((food) => (
          <li key={food.id} className="flex items-center gap-2 rounded-md border border-border p-3">
            <button
              type="button"
              onClick={() => void toggleFavourite(food)}
              className="min-h-12 min-w-12 text-lg"
              style={{ touchAction: "manipulation", color: food.isFavourite ? "var(--on-target)" : "var(--muted-foreground)" }}
              aria-label={food.isFavourite ? "Unfavourite" : "Favourite"}
            >
              {food.isFavourite ? "★" : "☆"}
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{food.name}</p>
              <p className="truncate font-mono text-xs text-muted-foreground tabular-nums">
                {Math.round(food.kcalPer100g)} kcal · {Math.round(food.proteinPer100g)}p ·{" "}
                {Math.round(food.carbsPer100g)}c · {Math.round(food.fatPer100g)}f / 100g
                {food.useCount > 0 ? ` · used ${food.useCount}×` : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={() => startEdit(food)}
              className="min-h-12 rounded-md border border-border px-2 text-xs"
              style={{ touchAction: "manipulation" }}
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => void remove(food)}
              className="min-h-12 rounded-md px-2 text-xs text-muted-foreground"
              style={{ touchAction: "manipulation" }}
            >
              Delete
            </button>
          </li>
        ))}
        {visible.length === 0 && (
          <li className="text-sm text-muted-foreground">
            {filter.trim()
              ? `Nothing matches “${filter}”. Add it below and it'll be there next time.`
              : "No foods yet. Add the ten things you actually eat and the diary becomes fast."}
          </li>
        )}
      </ul>
    </div>
  );
}

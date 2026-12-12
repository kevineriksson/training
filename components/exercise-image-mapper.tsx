"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ExerciseImage } from "@/components/exercise-image";

export interface MappableExercise {
  id: string;
  name: string;
  mapping: {
    externalId: string | null;
    imagePaths: string[];
    matchScore: number | null;
    isManual: boolean;
  } | null;
}

interface SearchResult {
  id: string;
  name: string;
  images: string[];
  primaryMuscles: string[];
}

export function ExerciseImageMapper({
  exercises,
  libraryAvailable,
  librarySize,
}: {
  exercises: MappableExercise[];
  libraryAvailable: boolean;
  librarySize: number;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [autoReport, setAutoReport] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [showMapped, setShowMapped] = useState(false);

  const mapped = exercises.filter((e) => e.mapping);
  const unmapped = exercises.filter((e) => !e.mapping);
  const visible = showMapped ? exercises : unmapped;

  async function runAutoMatch() {
    setBusy(true);
    try {
      const res = await fetch("/api/exercise-images/automatch", { method: "POST" });
      const data = await res.json();
      setAutoReport(
        res.ok
          ? `Auto-matched ${data.report.matched} of ${data.report.total}. ${data.report.unmatchedCount} need mapping by hand.`
          : data.error
      );
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function search(value: string) {
    setQuery(value);
    if (value.trim().length < 2) {
      setResults([]);
      return;
    }
    const res = await fetch(`/api/exercise-images/search?q=${encodeURIComponent(value)}`);
    const data = await res.json();
    setResults(data.results ?? []);
  }

  async function assign(exerciseId: string, libraryId: string | null) {
    await fetch("/api/exercise-images/map", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ exerciseId, libraryId }),
    });
    setOpenId(null);
    setQuery("");
    setResults([]);
    router.refresh();
  }

  function openFor(exercise: MappableExercise) {
    setOpenId(exercise.id);
    void search(exercise.name);
  }

  return (
    <div className="flex flex-col gap-4 p-4 pb-24">
      <div>
        <h1 className="text-xl font-semibold">Exercise images</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Public-domain demo photos from free-exercise-db. Auto-matching only accepts confident
          matches &mdash; the rest are quicker to pick by hand than to get wrong.
        </p>
      </div>

      {!libraryAvailable && (
        <div className="rounded-md border p-3 text-sm" style={{ borderColor: "var(--drift-amber)" }}>
          Library not downloaded yet. Run <code className="font-mono">npm run fetch:exercises</code>.
        </div>
      )}

      <div className="flex items-center justify-between rounded-md border border-border p-3">
        <div>
          <p className="font-mono text-lg tabular-nums">
            {mapped.length} / {exercises.length}
          </p>
          <p className="text-xs text-muted-foreground">mapped · {librarySize} in library</p>
        </div>
        <button
          type="button"
          disabled={busy || !libraryAvailable}
          onClick={runAutoMatch}
          className="min-h-12 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
          style={{ touchAction: "manipulation" }}
        >
          {busy ? "Matching…" : "Run auto-match"}
        </button>
      </div>

      {autoReport && <p className="text-xs text-muted-foreground">{autoReport}</p>}

      <button
        type="button"
        onClick={() => setShowMapped((v) => !v)}
        className="min-h-12 self-start text-sm underline underline-offset-2"
        style={{ touchAction: "manipulation" }}
      >
        {showMapped ? `Show only unmapped (${unmapped.length})` : `Show all (${exercises.length})`}
      </button>

      <ul className="flex flex-col gap-2">
        {visible.map((exercise) => (
          <li key={exercise.id} className="rounded-md border border-border p-3">
            <div className="flex items-center gap-3">
              <ExerciseImage
                imagePaths={exercise.mapping?.imagePaths ?? []}
                alt={exercise.name}
                className="h-14 w-14 shrink-0 rounded object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{exercise.name}</p>
                {exercise.mapping ? (
                  <p className="truncate text-xs text-muted-foreground">
                    {exercise.mapping.externalId}
                    {exercise.mapping.isManual
                      ? " · manual"
                      : exercise.mapping.matchScore
                        ? ` · ${(exercise.mapping.matchScore * 100).toFixed(0)}% match`
                        : ""}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">No image</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => (openId === exercise.id ? setOpenId(null) : openFor(exercise))}
                className="min-h-12 rounded-md border border-border px-3 text-xs"
                style={{ touchAction: "manipulation" }}
              >
                {exercise.mapping ? "Change" : "Pick"}
              </button>
            </div>

            {openId === exercise.id && (
              <div className="mt-3 flex flex-col gap-2">
                <input
                  value={query}
                  onChange={(e) => void search(e.target.value)}
                  placeholder="Search the library…"
                  className="min-h-12 w-full rounded-md border border-input bg-transparent px-2"
                />
                <ul className="flex flex-col gap-1">
                  {results.map((result) => (
                    <li key={result.id}>
                      <button
                        type="button"
                        onClick={() => void assign(exercise.id, result.id)}
                        className="flex w-full items-center gap-3 rounded-md border border-border p-2 text-left"
                        style={{ touchAction: "manipulation" }}
                      >
                        <ExerciseImage
                          imagePaths={result.images}
                          alt={result.name}
                          className="h-12 w-12 shrink-0 rounded object-cover"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">{result.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {result.primaryMuscles.join(", ")}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                {exercise.mapping && (
                  <button
                    type="button"
                    onClick={() => void assign(exercise.id, null)}
                    className="min-h-12 text-xs underline underline-offset-2"
                    style={{ touchAction: "manipulation" }}
                  >
                    Clear this mapping
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

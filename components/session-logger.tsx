"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { epley1RM } from "@/lib/formulas";
import { useOfflineQueue } from "@/lib/offline/use-offline-queue";
import { syncNow } from "@/lib/offline/sync";
import { useWakeLock } from "@/lib/hooks/use-wake-lock";
import { useRestTimer } from "@/lib/hooks/use-rest-timer";
import { useSwipe } from "@/lib/hooks/use-swipe";
import { ExerciseImage } from "@/components/exercise-image";
import type { IntensityTechnique } from "@/lib/import/minmax";

export interface ExerciseSlot {
  prescriptionId: string;
  exerciseId: string;
  exerciseName: string;
  subs: { id: string; name: string }[];
  intensityTechnique: IntensityTechnique;
  workingSets: number;
  warmupSetsLow: number;
  warmupSetsHigh: number;
  repLow: number | null;
  repHigh: number | null;
  rirSet1: number;
  rirSet2: number | null;
  restSecondsLow: number;
  restSecondsHigh: number;
  notes: string | null;
  lastWeek: { weightKg: number; reps: number; actualRir: number | null }[];
  alreadyLogged: { id: string; setIndex: number; weightKg: number; reps: number; actualRir: number | null }[];
  currentE1rmPR: number | null;
  imagePaths: string[];
}

interface SessionLoggerProps {
  existingSessionId: string | null;
  date: string;
  programDayId: string;
  dayLabel: string;
  exercises: ExerciseSlot[];
}

const TECHNIQUE_INFO: Record<IntensityTechnique, string | null> = {
  NONE: null,
  MYO_REPS: "Myo-reps: rest ~15s after reaching near-failure, squeeze out a few more, repeat 2-3 mini-sets.",
  LENGTHENED_PARTIALS: "Lengthened partials: after failure, keep doing partial reps in the stretched position.",
  DROP_SETS: "Drop set: immediately drop the weight ~25% and keep going to failure again.",
  STATIC_HOLD: "Static hold: hold the contracted position instead of counting reps.",
};

interface SetRow {
  id: string;
  setIndex: number;
  weightKg: string;
  reps: string;
  holdSeconds: string;
  rir: number;
  checked: boolean;
  isPR: boolean;
}

interface DropRow {
  id: string;
  dropIndex: number;
  weightKg: string;
  reps: string;
  checked: boolean;
}

const SKIP_REASONS = ["Time", "Fatigue", "Illness", "Travel", "Motivation", "Injury"] as const;

function makeInitialRows(ex: ExerciseSlot): SetRow[] {
  return Array.from({ length: ex.workingSets }, (_, i) => {
    const existing = ex.alreadyLogged.find((s) => s.setIndex === i);
    const defaultRir = i === 0 ? ex.rirSet1 : ex.rirSet2 ?? ex.rirSet1;
    return {
      id: existing?.id ?? crypto.randomUUID(),
      setIndex: i,
      weightKg: existing ? String(existing.weightKg) : "",
      reps: existing ? String(existing.reps) : "",
      holdSeconds: "",
      rir: existing?.actualRir ?? defaultRir,
      checked: !!existing,
      isPR: false,
    };
  });
}

export function SessionLogger({ existingSessionId, date, programDayId, dayLabel, exercises }: SessionLoggerProps) {
  const router = useRouter();
  const { pendingCount, enqueue } = useOfflineQueue();
  const [sessionId] = useState(() => existingSessionId ?? crypto.randomUUID());
  const [sessionStarted, setSessionStarted] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [activeExerciseByPrescription, setActiveExerciseByPrescription] = useState<Record<string, { id: string; name: string }>>(
    {}
  );
  const [rowsByPrescription, setRowsByPrescription] = useState<Record<string, SetRow[]>>(() =>
    Object.fromEntries(exercises.map((ex) => [ex.prescriptionId, makeInitialRows(ex)]))
  );
  const [dropsByPrescription, setDropsByPrescription] = useState<Record<string, DropRow[]>>({});
  const [bestE1rm, setBestE1rm] = useState<Record<string, number | null>>(() =>
    Object.fromEntries(exercises.map((ex) => [ex.exerciseId, ex.currentE1rmPR]))
  );
  const [skipDialogOpen, setSkipDialogOpen] = useState(false);
  const [finished, setFinished] = useState(false);
  const [saving, setSaving] = useState(false);
  const [imageIndex, setImageIndex] = useState(0);

  const restTimer = useRestTimer(`rest-${sessionId}`);
  useWakeLock(!finished);

  function goToExercise(next: (current: number) => number) {
    setCurrentIndex((i) => Math.max(0, Math.min(exercises.length - 1, next(i))));
    setImageIndex(0); // each exercise starts on its own "start position" photo
  }

  const swipeHandlers = useSwipe(
    () => goToExercise((i) => i + 1),
    () => goToExercise((i) => i - 1)
  );

  function ensureSessionStarted(): Promise<void> {
    if (sessionStarted) return Promise.resolve();
    setSessionStarted(true);
    return enqueue("session.upsert", { id: sessionId, date, programDayId });
  }

  /** Finishing or skipping is what moves the program on to the next workout. Wait for it to
   * reach the server before going home, so the Today card already shows what's next. Offline,
   * it gives up after a few seconds and the queue syncs it later. */
  async function endSessionAndGoHome(kind: "session.complete" | "session.skip", payload: Record<string, unknown>) {
    setSaving(true);
    await ensureSessionStarted(); // finishing without logging a set must still create the session first
    await enqueue(kind, { id: sessionId, ...payload });
    await syncNow();
    router.push("/");
  }

  const ex = exercises[currentIndex];
  const active = activeExerciseByPrescription[ex.prescriptionId] ?? { id: ex.exerciseId, name: ex.exerciseName };
  const rows = rowsByPrescription[ex.prescriptionId];
  const drops = dropsByPrescription[ex.prescriptionId] ?? [];
  const isLastSetTechnique = ex.intensityTechnique !== "NONE";
  const isDropTrigger = isLastSetTechnique && ex.intensityTechnique === "DROP_SETS";
  const explainer = TECHNIQUE_INFO[ex.intensityTechnique];

  const totalChecked = useMemo(
    () => Object.values(rowsByPrescription).reduce((sum, rs) => sum + rs.filter((r) => r.checked).length, 0),
    [rowsByPrescription]
  );

  function updateRow(setIndex: number, patch: Partial<SetRow>) {
    setRowsByPrescription((prev) => ({
      ...prev,
      [ex.prescriptionId]: prev[ex.prescriptionId].map((r) => (r.setIndex === setIndex ? { ...r, ...patch } : r)),
    }));
  }

  function checkSet(row: SetRow) {
    void ensureSessionStarted();
    const isHold = isLastSetTechnique && ex.intensityTechnique === "STATIC_HOLD" && row.setIndex === ex.workingSets - 1;
    const lastWeekSet = ex.lastWeek[row.setIndex];

    if (row.checked) {
      updateRow(row.setIndex, { checked: false });
      return;
    }

    const weightKg = row.weightKg !== "" ? Number(row.weightKg) : lastWeekSet?.weightKg ?? 0;
    const reps = isHold ? 0 : row.reps !== "" ? Number(row.reps) : lastWeekSet?.reps ?? ex.repLow ?? 0;
    const holdSeconds = isHold ? (row.holdSeconds !== "" ? Number(row.holdSeconds) : undefined) : undefined;
    const e1rm = epley1RM(weightKg, reps || 1);
    const priorBest = bestE1rm[active.id] ?? null;
    const isPR = !isHold && (priorBest === null || e1rm > priorBest);
    if (isPR) setBestE1rm((prev) => ({ ...prev, [active.id]: e1rm }));

    updateRow(row.setIndex, { checked: true, weightKg: String(weightKg), reps: String(reps), isPR });

    void enqueue("setlog.upsert", {
      id: row.id,
      sessionId,
      prescriptionId: ex.prescriptionId,
      exerciseId: active.id,
      setIndex: row.setIndex,
      weightKg,
      reps,
      actualRir: row.rir,
      holdSeconds,
    });

    restTimer.start(Math.round((ex.restSecondsLow + ex.restSecondsHigh) / 2));
  }

  function checkDrop(drop: DropRow) {
    if (drop.checked) return;
    const weightKg = Number(drop.weightKg || 0);
    const reps = Number(drop.reps || 0);
    setDropsByPrescription((prev) => ({
      ...prev,
      [ex.prescriptionId]: (prev[ex.prescriptionId] ?? []).map((d) => (d.id === drop.id ? { ...d, checked: true } : d)),
    }));
    void enqueue("setlog.upsert", {
      id: drop.id,
      sessionId,
      prescriptionId: ex.prescriptionId,
      exerciseId: active.id,
      setIndex: ex.workingSets + drop.dropIndex - 1,
      weightKg,
      reps,
      isDropSet: true,
      dropIndex: drop.dropIndex,
    });
  }

  function addDrop() {
    setDropsByPrescription((prev) => {
      const existing = prev[ex.prescriptionId] ?? [];
      if (existing.length >= 2) return prev;
      return {
        ...prev,
        [ex.prescriptionId]: [
          ...existing,
          { id: crypto.randomUUID(), dropIndex: existing.length + 1, weightKg: "", reps: "", checked: false },
        ],
      };
    });
  }

  function substitute(sub: { id: string; name: string } | null) {
    setActiveExerciseByPrescription((prev) => {
      const next = { ...prev };
      if (sub) next[ex.prescriptionId] = sub;
      else delete next[ex.prescriptionId];
      return next;
    });
  }

  function submitSkip(reason: string) {
    setSkipDialogOpen(false);
    void endSessionAndGoHome("session.skip", { wasSkipped: true, skipReason: reason });
  }

  function finishSession() {
    setFinished(true);
    void endSessionAndGoHome("session.complete", { endedAt: new Date().toISOString() });
  }

  const totalWorkingSets = exercises.reduce((sum, e) => sum + e.workingSets, 0);

  return (
    <div className={`flex flex-col gap-3 p-4 ${restTimer.isActive ? "pb-40" : "pb-20"}`} {...swipeHandlers}>
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-muted-foreground">
            {dayLabel} ·{" "}
            <span className="font-mono tabular-nums">
              {totalChecked} / {totalWorkingSets} sets
            </span>
          </p>
          <h1 className="text-lg font-semibold">
            {currentIndex + 1} / {exercises.length}
          </h1>
        </div>
        <div className="flex items-center gap-3">
          {pendingCount > 0 && (
            <span className="rounded-full border border-drift-amber px-2 py-1 text-xs text-drift-amber">
              {pendingCount} unsynced
            </span>
          )}
          <button
            type="button"
            onClick={() => setSkipDialogOpen(true)}
            disabled={saving}
            className="min-h-12 rounded-md px-3 text-sm text-muted-foreground disabled:opacity-60"
            style={{ touchAction: "manipulation" }}
          >
            {saving ? "Saving…" : "Skip"}
          </button>
        </div>
      </div>

      <div className="rounded-md border border-border p-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-lg font-semibold">{active.name}</p>
            {active.id !== ex.exerciseId && (
              <p className="text-xs" style={{ color: "var(--drift-amber)" }}>
                Substituted for {ex.exerciseName}
              </p>
            )}
          </div>
          {ex.subs.length > 0 && (
            <div className="flex gap-1">
              {active.id !== ex.exerciseId && (
                <button
                  type="button"
                  onClick={() => substitute(null)}
                  className="min-h-12 rounded-md border border-border px-2 text-xs"
                  style={{ touchAction: "manipulation" }}
                >
                  Reset
                </button>
              )}
              {ex.subs.map((sub, i) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => substitute(sub)}
                  className="min-h-12 rounded-md border border-border px-2 text-xs"
                  style={{ touchAction: "manipulation" }}
                >
                  Sub {i + 1}
                </button>
              ))}
            </div>
          )}
        </div>

        <p className="mt-2 text-xs text-muted-foreground">
          {ex.warmupSetsLow === ex.warmupSetsHigh ? ex.warmupSetsLow : `${ex.warmupSetsLow}-${ex.warmupSetsHigh}`} warm-up
          set{ex.warmupSetsHigh === 1 ? "" : "s"} · {ex.workingSets} working ·{" "}
          {ex.repLow === null ? "hold" : ex.repHigh && ex.repHigh !== ex.repLow ? `${ex.repLow}-${ex.repHigh} reps` : `${ex.repLow} reps`} ·
          RIR {ex.rirSet1}
          {ex.rirSet2 !== null ? `/${ex.rirSet2}` : ""} · rest {Math.round(ex.restSecondsLow / 60)}-{Math.round(ex.restSecondsHigh / 60)}min
        </p>

        {explainer && (
          <p className="mt-2 rounded-md bg-secondary p-2 text-xs text-secondary-foreground">{explainer}</p>
        )}
        {ex.notes && <p className="mt-2 text-xs text-muted-foreground">{ex.notes}</p>}

        {ex.imagePaths.length > 0 && (
          <div className="relative mt-3">
            <ExerciseImage
              imagePaths={ex.imagePaths}
              index={imageIndex}
              alt={active.name}
              className="h-32 w-full rounded-md object-cover"
            />
            {ex.imagePaths.length > 1 && (
              <div className="absolute bottom-2 left-2 flex gap-1">
                {["Start", "End"].map((label, i) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setImageIndex(i)}
                    className="min-h-9 rounded-full border bg-black/70 px-3 text-xs"
                    style={{
                      touchAction: "manipulation",
                      borderColor: imageIndex === i ? "var(--on-target)" : "var(--border)",
                      color: imageIndex === i ? "var(--on-target)" : "var(--muted-foreground)",
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="mt-3 flex flex-col gap-3">
          <div className="-mb-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <span className="w-4" />
            <span className="flex-1 text-center">kg</span>
            <span className="flex-1 text-center">reps</span>
            <span className="w-11" />
          </div>
          {rows.map((row) => {
            const isHold = isLastSetTechnique && ex.intensityTechnique === "STATIC_HOLD" && row.setIndex === ex.workingSets - 1;
            const lastWeekSet = ex.lastWeek[row.setIndex];
            return (
              <div key={row.id} className="flex flex-col gap-1.5">
                <div className="flex items-center gap-1.5">
                  <span className="w-4 font-mono text-xs text-muted-foreground">{row.setIndex + 1}</span>
                  <div className="flex min-w-0 flex-1 items-center gap-0.5">
                    <button
                      type="button"
                      disabled={row.checked}
                      onClick={() => updateRow(row.setIndex, { weightKg: String(Math.max(0, Number(row.weightKg || lastWeekSet?.weightKg || 0) - 2.5)) })}
                      className="h-11 w-9 shrink-0 rounded-md border border-input disabled:opacity-40"
                      style={{ touchAction: "manipulation" }}
                    >
                      −
                    </button>
                    <input
                      inputMode="decimal"
                      disabled={row.checked}
                      value={row.weightKg}
                      placeholder={lastWeekSet ? String(lastWeekSet.weightKg) : "kg"}
                      onChange={(e) => updateRow(row.setIndex, { weightKg: e.target.value })}
                      className="h-11 min-w-0 flex-1 rounded-md border border-input bg-transparent px-0.5 text-center font-mono tabular-nums"
                    />
                    <button
                      type="button"
                      disabled={row.checked}
                      onClick={() => updateRow(row.setIndex, { weightKg: String(Number(row.weightKg || lastWeekSet?.weightKg || 0) + 2.5) })}
                      className="h-11 w-9 shrink-0 rounded-md border border-input disabled:opacity-40"
                      style={{ touchAction: "manipulation" }}
                    >
                      +
                    </button>
                  </div>
                  <div className="flex min-w-0 flex-1 items-center gap-0.5">
                    {isHold ? (
                      <input
                        inputMode="numeric"
                        disabled={row.checked}
                        value={row.holdSeconds}
                        placeholder="sec"
                        onChange={(e) => updateRow(row.setIndex, { holdSeconds: e.target.value })}
                        className="h-11 min-w-0 flex-1 rounded-md border border-input bg-transparent px-0.5 text-center font-mono tabular-nums"
                      />
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={row.checked}
                          onClick={() => updateRow(row.setIndex, { reps: String(Math.max(0, Number(row.reps || lastWeekSet?.reps || 0) - 1)) })}
                          className="h-11 w-9 shrink-0 rounded-md border border-input disabled:opacity-40"
                          style={{ touchAction: "manipulation" }}
                        >
                          −
                        </button>
                        <input
                          inputMode="numeric"
                          disabled={row.checked}
                          value={row.reps}
                          placeholder={lastWeekSet ? String(lastWeekSet.reps) : "reps"}
                          onChange={(e) => updateRow(row.setIndex, { reps: e.target.value })}
                          className="h-11 min-w-0 flex-1 rounded-md border border-input bg-transparent px-0.5 text-center font-mono tabular-nums"
                        />
                        <button
                          type="button"
                          disabled={row.checked}
                          onClick={() => updateRow(row.setIndex, { reps: String(Number(row.reps || lastWeekSet?.reps || 0) + 1) })}
                          className="h-11 w-9 shrink-0 rounded-md border border-input disabled:opacity-40"
                          style={{ touchAction: "manipulation" }}
                        >
                          +
                        </button>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => checkSet(row)}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg font-bold"
                    style={{
                      touchAction: "manipulation",
                      backgroundColor: row.checked ? "var(--on-target)" : "var(--secondary)",
                      color: row.checked ? "var(--on-target-foreground)" : "var(--secondary-foreground)",
                    }}
                  >
                    ✓
                  </button>
                </div>

                <div className="ml-[22px] flex items-center gap-1">
                  {[0, 1, 2, 3, 4].map((n) => (
                    <button
                      key={n}
                      type="button"
                      disabled={row.checked}
                      onClick={() => updateRow(row.setIndex, { rir: n })}
                      className="min-h-8 min-w-8 rounded-full border text-xs disabled:opacity-40"
                      style={{
                        touchAction: "manipulation",
                        borderColor: row.rir === n ? "var(--on-target)" : "var(--border)",
                        color: row.rir === n ? "var(--on-target)" : "var(--muted-foreground)",
                      }}
                    >
                      {n}
                    </button>
                  ))}
                  <span className="text-xs text-muted-foreground">RIR</span>
                  {row.isPR && <span className="ml-1 text-xs font-semibold text-drift-amber">New PR!</span>}
                </div>
              </div>
            );
          })}

          {isDropTrigger && rows[rows.length - 1]?.checked && (
            <div className="flex flex-col gap-2 border-t border-border pt-2">
              {drops.map((drop) => (
                <div key={drop.id} className="flex items-center gap-2">
                  <span className="w-5 font-mono text-xs text-muted-foreground">↓{drop.dropIndex}</span>
                  <input
                    inputMode="decimal"
                    disabled={drop.checked}
                    value={drop.weightKg}
                    placeholder="kg"
                    onChange={(e) =>
                      setDropsByPrescription((prev) => ({
                        ...prev,
                        [ex.prescriptionId]: prev[ex.prescriptionId].map((d) =>
                          d.id === drop.id ? { ...d, weightKg: e.target.value } : d
                        ),
                      }))
                    }
                    className="min-h-12 flex-1 rounded-md border border-input bg-transparent px-2 text-center font-mono tabular-nums"
                  />
                  <input
                    inputMode="numeric"
                    disabled={drop.checked}
                    value={drop.reps}
                    placeholder="reps"
                    onChange={(e) =>
                      setDropsByPrescription((prev) => ({
                        ...prev,
                        [ex.prescriptionId]: prev[ex.prescriptionId].map((d) =>
                          d.id === drop.id ? { ...d, reps: e.target.value } : d
                        ),
                      }))
                    }
                    className="min-h-12 flex-1 rounded-md border border-input bg-transparent px-2 text-center font-mono tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => checkDrop(drop)}
                    className="flex min-h-12 min-w-12 items-center justify-center rounded-full text-lg font-bold"
                    style={{
                      touchAction: "manipulation",
                      backgroundColor: drop.checked ? "var(--on-target)" : "var(--secondary)",
                      color: drop.checked ? "var(--on-target-foreground)" : "var(--secondary-foreground)",
                    }}
                  >
                    ✓
                  </button>
                </div>
              ))}
              {drops.length < 2 && (
                <button
                  type="button"
                  onClick={addDrop}
                  className="min-h-12 self-start text-xs underline underline-offset-2"
                  style={{ touchAction: "manipulation" }}
                >
                  + Add drop set
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-(--nav-h) z-40 mx-auto max-w-md border-t border-border bg-background/95 backdrop-blur">
        {restTimer.isActive && (
          <div className="flex items-center justify-between border-b border-border px-4 py-2">
            <span className="text-sm text-muted-foreground">Resting</span>
            <span className="font-mono text-2xl tabular-nums">
              {Math.floor(restTimer.remaining / 60)}:{String(restTimer.remaining % 60).padStart(2, "0")}
            </span>
            <button
              type="button"
              onClick={restTimer.clear}
              className="min-h-12 rounded-md border border-border px-3 text-xs"
              style={{ touchAction: "manipulation" }}
            >
              Skip rest
            </button>
          </div>
        )}
        <div className="flex gap-2 px-4 py-2">
          <button
            type="button"
            disabled={currentIndex === 0}
            onClick={() => goToExercise((i) => i - 1)}
            className="min-h-12 flex-1 rounded-md border border-border disabled:opacity-40"
            style={{ touchAction: "manipulation" }}
          >
            ← Prev
          </button>
          {currentIndex < exercises.length - 1 ? (
            <button
              type="button"
              onClick={() => goToExercise((i) => i + 1)}
              className="min-h-12 flex-1 rounded-md border border-border"
              style={{ touchAction: "manipulation" }}
            >
              Next →
            </button>
          ) : (
            <button
              type="button"
              onClick={finishSession}
              disabled={saving}
              className="min-h-12 flex-1 rounded-md bg-primary font-medium text-primary-foreground disabled:opacity-60"
              style={{ touchAction: "manipulation" }}
            >
              {saving ? "Saving…" : "Finish session"}
            </button>
          )}
        </div>
      </div>

      {skipDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/60">
          <div className="w-full rounded-t-lg bg-background p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <h2 className="mb-3 font-medium">Why skip today?</h2>
            <div className="grid grid-cols-2 gap-2">
              {SKIP_REASONS.map((reason) => (
                <button
                  key={reason}
                  type="button"
                  onClick={() => submitSkip(reason)}
                  className="min-h-12 rounded-md border border-border"
                  style={{ touchAction: "manipulation" }}
                >
                  {reason}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setSkipDialogOpen(false)}
              className="mt-3 min-h-12 w-full text-sm text-muted-foreground"
              style={{ touchAction: "manipulation" }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

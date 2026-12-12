import { prisma } from "@/lib/prisma";
import { getTodaysProgramDay, getLastLoggedSets, getExistingSession } from "@/lib/session-day";
import { SessionLogger, type ExerciseSlot } from "@/components/session-logger";

export const dynamic = "force-dynamic";

export default async function SessionPage() {
  const todaysDay = await getTodaysProgramDay();

  if (todaysDay.status !== "found") {
    return (
      <div className="p-4 text-sm text-muted-foreground">
        {todaysDay.status === "no_program" && "No program imported yet."}
        {todaysDay.status === "not_started" && `${todaysDay.program.name} hasn't started yet.`}
        {todaysDay.status === "finished" && `${todaysDay.program.name} is complete.`}
      </div>
    );
  }

  if (todaysDay.day.isRestDay) {
    return <div className="p-4 text-sm text-muted-foreground">Rest day — nothing to log.</div>;
  }

  const existingSession = await getExistingSession(todaysDay.date, todaysDay.day.id);

  const exerciseIds = todaysDay.day.prescriptions.map((p) => p.exerciseId);
  const bestE1rmRows = await prisma.personalRecord.findMany({
    where: { exerciseId: { in: exerciseIds }, kind: "E1RM" },
  });
  const bestE1rmByExercise = new Map<string, number>();
  for (const row of bestE1rmRows) {
    bestE1rmByExercise.set(row.exerciseId, Math.max(bestE1rmByExercise.get(row.exerciseId) ?? 0, row.value));
  }

  const existingSetLogs = existingSession
    ? await prisma.setLog.findMany({ where: { sessionId: existingSession.id } })
    : [];

  const mappings = await prisma.exerciseImageMapping.findMany({ where: { exerciseId: { in: exerciseIds } } });
  const imagePathsByExercise = new Map<string, string[]>(
    mappings.map((m) => [m.exerciseId, JSON.parse(m.imagePaths) as string[]])
  );

  const exercises: ExerciseSlot[] = await Promise.all(
    todaysDay.day.prescriptions.map(async (p) => {
      const lastSets = await getLastLoggedSets(p.exerciseId, todaysDay.date);
      const todaysSets = existingSetLogs.filter((s) => s.exerciseId === p.exerciseId && !s.isWarmup);
      return {
        prescriptionId: p.id,
        exerciseId: p.exerciseId,
        exerciseName: p.exercise.name,
        subs: [p.sub1Exercise, p.sub2Exercise].filter((e): e is NonNullable<typeof e> => e !== null),
        intensityTechnique: p.intensityTechnique,
        workingSets: p.workingSets,
        warmupSetsLow: p.warmupSetsLow,
        warmupSetsHigh: p.warmupSetsHigh,
        repLow: p.repLow,
        repHigh: p.repHigh,
        rirSet1: p.rirSet1,
        rirSet2: p.rirSet2,
        restSecondsLow: p.restSecondsLow,
        restSecondsHigh: p.restSecondsHigh,
        notes: p.notes,
        lastWeek: lastSets.map((s) => ({ weightKg: s.weightKg, reps: s.reps, actualRir: s.actualRir })),
        alreadyLogged: todaysSets.map((s) => ({
          id: s.id,
          setIndex: s.setIndex,
          weightKg: s.weightKg,
          reps: s.reps,
          actualRir: s.actualRir,
        })),
        currentE1rmPR: bestE1rmByExercise.get(p.exerciseId) ?? null,
        imagePaths: imagePathsByExercise.get(p.exerciseId) ?? [],
      };
    })
  );

  return (
    <SessionLogger
      existingSessionId={existingSession?.id ?? null}
      date={todaysDay.date}
      programDayId={todaysDay.day.id}
      dayLabel={todaysDay.day.label}
      exercises={exercises}
    />
  );
}

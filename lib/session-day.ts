import { differenceInCalendarDays, parseISO, format } from "date-fns";
import { prisma } from "@/lib/prisma";
import { nextTrainingDay } from "@/lib/program-progress";

export type TodaysProgramDay =
  | { status: "no_program" }
  | { status: "not_started"; program: { name: string; startDate: string; weeksTotal: number }; daysUntilStart: number }
  | { status: "finished"; program: { name: string; weeksTotal: number } }
  | {
      status: "found";
      date: string;
      program: { id: string; name: string };
      day: NonNullable<Awaited<ReturnType<typeof fetchProgramDay>>>;
      /** The workout finished earlier today, if any — today's card then shows what's next. */
      completedToday: { label: string } | null;
    };

async function fetchProgramDay(id: string) {
  return prisma.programDay.findUnique({
    where: { id },
    include: {
      programWeek: true,
      prescriptions: {
        orderBy: { orderIndex: "asc" },
        include: { exercise: true, sub1Exercise: true, sub2Exercise: true },
      },
    },
  });
}

/** The workout to do next. Progress is driven by completions, not the calendar: finishing a
 * session (or deliberately skipping it) moves you on to the next training day, and nothing
 * else does — miss a few days and the same workout is still waiting. A session that was
 * started but never finished doesn't count, so closing the logger without tapping Finish
 * keeps that workout up next. */
export async function getTodaysProgramDay(): Promise<TodaysProgramDay> {
  const program = await prisma.program.findFirst({ orderBy: { importedAt: "desc" } });
  if (!program) return { status: "no_program" };

  const today = new Date();
  const dateStr = format(today, "yyyy-MM-dd");

  const [days, doneSessions] = await Promise.all([
    prisma.programDay.findMany({
      where: { programWeek: { programId: program.id } },
      select: { id: true, dayIndex: true, isRestDay: true, programWeek: { select: { weekNumber: true } } },
    }),
    prisma.workoutSession.findMany({
      where: {
        programDay: { programWeek: { programId: program.id } },
        OR: [{ endedAt: { not: null } }, { wasSkipped: true }],
      },
      select: { programDayId: true, date: true, endedAt: true, wasSkipped: true, programDay: { select: { label: true } } },
    }),
  ]);

  // The start date only gates the very first session; once you've begun, completions alone move you on.
  if (doneSessions.length === 0) {
    const daysUntilStart = differenceInCalendarDays(parseISO(program.startDate), today);
    if (daysUntilStart > 0) return { status: "not_started", program, daysUntilStart };
  }

  const next = nextTrainingDay(
    days.map((d) => ({ id: d.id, weekNumber: d.programWeek.weekNumber, dayIndex: d.dayIndex, isRestDay: d.isRestDay })),
    doneSessions.flatMap((s) => (s.programDayId ? [s.programDayId] : []))
  );
  if (!next) return { status: "finished", program };

  const day = await fetchProgramDay(next.id);
  if (!day) return { status: "no_program" };

  const finishedToday = doneSessions
    .filter((s) => s.date === dateStr && !s.wasSkipped && s.endedAt)
    .sort((a, b) => b.endedAt!.getTime() - a.endedAt!.getTime())[0];
  const completedToday = finishedToday?.programDay ? { label: finishedToday.programDay.label } : null;

  return { status: "found", date: dateStr, program, day, completedToday };
}

export function estimateSessionMinutes(
  prescriptions: { workingSets: number; restSecondsLow: number; restSecondsHigh: number }[]
) {
  const totalSeconds = prescriptions.reduce((sum, p) => {
    const avgRest = (p.restSecondsLow + p.restSecondsHigh) / 2;
    const secondsPerSet = avgRest + 40; // ~40s of actual lifting per working set
    return sum + p.workingSets * secondsPerSet;
  }, 0);
  return Math.round(totalSeconds / 60);
}

/** Most recent previous session's sets for an exercise, in setIndex order — used as the
 * "beat last week" placeholder in the logger. Matches by exercise, not by week offset, so it
 * still works across substitutions or reordered days. */
export async function getLastLoggedSets(exerciseId: string, beforeDate: string) {
  const lastSession = await prisma.workoutSession.findFirst({
    where: { date: { lt: beforeDate }, setLogs: { some: { exerciseId } }, wasSkipped: false },
    orderBy: { date: "desc" },
  });
  if (!lastSession) return [];
  return prisma.setLog.findMany({
    where: { sessionId: lastSession.id, exerciseId, isWarmup: false },
    orderBy: { setIndex: "asc" },
  });
}

export async function getExistingSession(date: string, programDayId: string) {
  return prisma.workoutSession.findFirst({ where: { date, programDayId } });
}

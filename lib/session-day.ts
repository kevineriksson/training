import { differenceInCalendarDays, parseISO, format } from "date-fns";
import { prisma } from "@/lib/prisma";

export type TodaysProgramDay =
  | { status: "no_program" }
  | { status: "not_started"; program: { name: string; startDate: string; weeksTotal: number }; daysUntilStart: number }
  | { status: "finished"; program: { name: string; weeksTotal: number } }
  | {
      status: "found";
      date: string;
      program: { id: string; name: string };
      day: NonNullable<Awaited<ReturnType<typeof fetchProgramDay>>>;
    };

async function fetchProgramDay(programId: string, weekNumber: number, dayIndex: number) {
  return prisma.programDay.findFirst({
    where: { dayIndex, programWeek: { programId, weekNumber } },
    include: {
      programWeek: true,
      prescriptions: {
        orderBy: { orderIndex: "asc" },
        include: { exercise: true, sub1Exercise: true, sub2Exercise: true },
      },
    },
  });
}

export async function getTodaysProgramDay(): Promise<TodaysProgramDay> {
  const program = await prisma.program.findFirst({ orderBy: { importedAt: "desc" } });
  if (!program) return { status: "no_program" };

  const today = new Date();
  const dateStr = format(today, "yyyy-MM-dd");
  const diffDays = differenceInCalendarDays(today, parseISO(program.startDate));
  if (diffDays < 0) return { status: "not_started", program, daysUntilStart: -diffDays };

  const weekNumber = Math.floor(diffDays / 7) + 1;
  const dayIndex = (diffDays % 7) + 1;
  if (weekNumber > program.weeksTotal) return { status: "finished", program };

  const day = await fetchProgramDay(program.id, weekNumber, dayIndex);
  if (!day) return { status: "no_program" };
  return { status: "found", date: dateStr, program, day };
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

import { prisma } from "@/lib/prisma";

/** The date of every real training session, oldest first — one entry per session. The same rule
 * as isTrainingSession in lib/training-days.ts: finished, or with working sets logged (Finish is
 * easy to forget). Skipped sessions and ones abandoned without a set don't count. */
export async function trainingSessionDates(): Promise<string[]> {
  const sessions = await prisma.workoutSession.findMany({
    where: {
      wasSkipped: false,
      OR: [{ endedAt: { not: null } }, { setLogs: { some: { isWarmup: false } } }],
    },
    select: { date: true },
    orderBy: { date: "asc" },
  });
  return sessions.map((s) => s.date);
}

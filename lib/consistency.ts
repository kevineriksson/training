import { addDays, differenceInCalendarDays, format, parseISO, startOfWeek, subWeeks } from "date-fns";
import { plannedSessionsForWeek, type ProgramWeekShape } from "@/lib/training-days";

/** Training consistency: did you do the sessions the program asks for, week by week.
 *
 * It counts sessions per week, never which weekday they landed on. Moving a workout to another
 * day costs nothing, and a missed day never changes which workout is next — that stays with
 * lib/program-progress.ts. A skipped session isn't training, so it doesn't count as done. */

/**
 * hit: every planned session is done
 * open: the week is still running and there are sessions left
 * missed: the week is over and came up short
 * none: nothing was planned (before the program started, or after it finished)
 */
export type WeekStatus = "hit" | "open" | "missed" | "none";

export interface TrainingWeek {
  weekStart: string;
  done: number;
  planned: number;
  status: WeekStatus;
}

export function mondayOf(date: string): string {
  return format(startOfWeek(parseISO(date), { weekStartsOn: 1 }), "yyyy-MM-dd");
}

export function datesOfWeek(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, i) => format(addDays(parseISO(weekStart), i), "yyyy-MM-dd"));
}

/** One week's sessions against what the program asked for. `trainingDates` holds one entry per
 * training session, so two sessions on the same day count as two. */
export function trainingWeek(
  weekStart: string,
  trainingDates: readonly string[],
  shape: ProgramWeekShape | null,
  today: string
): TrainingWeek {
  const dates = datesOfWeek(weekStart);
  const weekEnd = dates[6];
  const done = trainingDates.filter((d) => d >= weekStart && d <= weekEnd).length;
  const planned = shape ? plannedSessionsForWeek(dates, shape) : 0;

  let status: WeekStatus;
  if (planned === 0) status = "none";
  else if (done >= planned) status = "hit";
  else status = today > weekEnd ? "missed" : "open";

  return { weekStart, done, planned, status };
}

/** The `count` weeks ending with the one that starts on `lastWeekStart`, oldest first. */
export function recentTrainingWeeks(
  lastWeekStart: string,
  count: number,
  trainingDates: readonly string[],
  shape: ProgramWeekShape | null,
  today: string
): TrainingWeek[] {
  return Array.from({ length: count }, (_, i) => {
    const weekStart = format(subWeeks(parseISO(lastWeekStart), count - 1 - i), "yyyy-MM-dd");
    return trainingWeek(weekStart, trainingDates, shape, today);
  });
}

/** Weeks in a row with every planned session done. The week you're in adds to the streak once
 * it's hit, and can't break it before it's over. Weeks that planned nothing are stepped over. */
export function weekStreak(weeks: readonly TrainingWeek[]): { current: number; longest: number } {
  let run = 0;
  let longest = 0;
  for (const week of weeks) {
    if (week.status === "hit") run++;
    else if (week.status === "missed") run = 0;
    longest = Math.max(longest, run);
  }
  return { current: run, longest };
}

/** Share of the planned sessions that got done, 0-100. Extra sessions don't push it past 100.
 * Null when nothing was planned, because there is nothing to score. */
export function consistencyScore(week: Pick<TrainingWeek, "done" | "planned">): number | null {
  if (week.planned <= 0) return null;
  return Math.min(100, (week.done / week.planned) * 100);
}

/** Days left to train in the week, counting today unless you've already trained today. */
export function daysLeftInWeek(weekStart: string, today: string, trainedToday: boolean): number {
  const weekEnd = datesOfWeek(weekStart)[6];
  if (today > weekEnd) return 0;
  const from = today < weekStart ? weekStart : today;
  return differenceInCalendarDays(parseISO(weekEnd), parseISO(from)) + (trainedToday ? 0 : 1);
}

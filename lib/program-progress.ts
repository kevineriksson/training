/** Completion-driven progression through the imported program.
 *
 * The calendar no longer decides what today's session is: you move on to the next training
 * day only once you finish (or deliberately skip) the current one. Miss a few days and the
 * same workout is still waiting for you; train two days running and you get the next one
 * straight away.
 *
 * Rest days are stepped over. They exist in the spreadsheet to space out a calendar week,
 * and with completion-driven progression a rest day is simply any day you don't train.
 */

export interface SequenceDay {
  id: string;
  weekNumber: number;
  dayIndex: number;
  isRestDay: boolean;
}

/** Program order: week by week, day by day within a week. */
export function orderProgramDays<T extends SequenceDay>(days: readonly T[]): T[] {
  return [...days].sort((a, b) => a.weekNumber - b.weekNumber || a.dayIndex - b.dayIndex);
}

/** The next training day to do, or null once every training day is behind you.
 *
 * Progress is measured from the furthest-along day you've completed or skipped, not from
 * the first day you haven't — so a gap in history (a day logged before this logic existed,
 * or one never opened at all) can't drag you back to week 1. */
export function nextTrainingDay<T extends SequenceDay>(days: readonly T[], doneDayIds: Iterable<string>): T | null {
  const ordered = orderProgramDays(days);
  const done = new Set(doneDayIds);

  let furthestDone = -1;
  ordered.forEach((day, i) => {
    if (done.has(day.id)) furthestDone = i;
  });

  return ordered.slice(furthestDone + 1).find((day) => !day.isRestDay) ?? null;
}

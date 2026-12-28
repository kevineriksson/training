/** What counts as having trained, and how many sessions a week asks for, now that the program
 * advances on completed workouts instead of the calendar. Everything that measures training
 * consistency reads these, so it follows the training you actually did rather than the spreadsheet's
 * day-of-week layout. */

export interface SessionLike {
  wasSkipped: boolean;
  endedAt: Date | null;
  /** Working (non-warm-up) sets logged in the session. */
  workingSets: number;
}

/** A session counts as training if it was finished, or if real work was logged in it — tapping
 * Finish is easy to forget, and the sets are the evidence. A skipped session, or one opened and
 * abandoned without a set, is not training. */
export function isTrainingSession(session: SessionLike): boolean {
  if (session.wasSkipped) return false;
  return session.endedAt !== null || session.workingSets > 0;
}

export interface ProgramWeekShape {
  /** First day the program could be trained: its start date, or the first session if earlier. */
  startDate: string;
  /** Training (non-rest) days the program prescribes per week, e.g. 5 for the Min-Max 5x. */
  trainingDaysPerWeek: number;
  /** Date the last training day was completed, or null while the program is still running. */
  finishedOn: string | null;
}

/** Sessions the program asks for in a given Monday-Sunday week. A full week asks for the
 * program's weekly count; the week you start in is pro-rated by the days left in it; weeks
 * before the start or after the program is finished ask for none. */
export function plannedSessionsForWeek(weekDates: readonly string[], shape: ProgramWeekShape): number {
  if (weekDates.length === 0) return 0;
  if (shape.finishedOn !== null && weekDates[0] > shape.finishedOn) return 0;
  const activeDays = weekDates.filter((date) => date >= shape.startDate).length;
  return Math.round((shape.trainingDaysPerWeek * activeDays) / 7);
}

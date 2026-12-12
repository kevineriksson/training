import { describe, expect, it } from "vitest";
import { isTrainingSession, plannedSessionsForWeek, type ProgramWeekShape } from "./training-days";

describe("isTrainingSession", () => {
  const ended = new Date("2026-12-12T08:00:00Z");

  it("counts a finished session", () => {
    expect(isTrainingSession({ wasSkipped: false, endedAt: ended, workingSets: 10 })).toBe(true);
  });

  it("counts a session with logged sets even if Finish was never tapped", () => {
    expect(isTrainingSession({ wasSkipped: false, endedAt: null, workingSets: 3 })).toBe(true);
  });

  it("doesn't count a session opened and abandoned without a set", () => {
    expect(isTrainingSession({ wasSkipped: false, endedAt: null, workingSets: 0 })).toBe(false);
  });

  it("doesn't count a skipped session, even with sets logged before skipping", () => {
    expect(isTrainingSession({ wasSkipped: true, endedAt: null, workingSets: 4 })).toBe(false);
  });
});

describe("plannedSessionsForWeek", () => {
  // Monday 7 Dec - Sunday 13 Dec 2026
  const WEEK = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"];
  const shape = (over: Partial<ProgramWeekShape> = {}): ProgramWeekShape => ({
    startDate: "2026-11-30",
    trainingDaysPerWeek: 5,
    finishedOn: null,
    ...over,
  });

  it("asks for the program's weekly count in a full week", () => {
    expect(plannedSessionsForWeek(WEEK, shape())).toBe(5);
  });

  it("asks for nothing in a week before the program starts", () => {
    expect(plannedSessionsForWeek(WEEK, shape({ startDate: "2026-12-14" }))).toBe(0);
  });

  it("pro-rates the week you start in", () => {
    // Starting Thursday leaves 4 of 7 days: round(5 * 4/7) = 3
    expect(plannedSessionsForWeek(WEEK, shape({ startDate: "2026-12-10" }))).toBe(3);
  });

  it("still asks for the full week in the week the program is finished", () => {
    expect(plannedSessionsForWeek(WEEK, shape({ finishedOn: "2026-12-09" }))).toBe(5);
  });

  it("asks for nothing once the program was finished before the week began", () => {
    expect(plannedSessionsForWeek(WEEK, shape({ finishedOn: "2026-12-06" }))).toBe(0);
  });

  it("handles an empty week", () => {
    expect(plannedSessionsForWeek([], shape())).toBe(0);
  });
});

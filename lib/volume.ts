export type MuscleGroup =
  | "chest"
  | "back"
  | "traps"
  | "sideDelts"
  | "rearDelts"
  | "biceps"
  | "triceps"
  | "forearms"
  | "quads"
  | "hamstrings"
  | "glutes"
  | "calves"
  | "abs"
  | "abductors";

export const MUSCLE_LABELS: Record<MuscleGroup, string> = {
  chest: "Chest",
  back: "Back / lats",
  traps: "Traps",
  sideDelts: "Side delts",
  rearDelts: "Rear delts",
  biceps: "Biceps",
  triceps: "Triceps",
  forearms: "Forearms",
  quads: "Quads",
  hamstrings: "Hamstrings",
  glutes: "Glutes",
  calves: "Calves",
  abs: "Abs",
  abductors: "Abductors",
};

/**
 * The imported spreadsheet carries no muscle data (it's a training plan, not an exercise
 * database), so volume has to be attributed by exercise name. Rules are ordered: the first
 * match wins, so narrower patterns must precede the broad ones they'd otherwise be swallowed
 * by — "Reverse Pec Deck" is rear delts, "Pec Deck" is chest.
 */
const MUSCLE_RULES: { pattern: RegExp; muscle: MuscleGroup }[] = [
  { pattern: /reverse (pec deck|cable crossover)|reverse .*flye/i, muscle: "rearDelts" },
  { pattern: /y-raise/i, muscle: "rearDelts" },
  { pattern: /lateral raise/i, muscle: "sideDelts" },
  { pattern: /shrug/i, muscle: "traps" },
  { pattern: /wrist (curl|extension)|zottman|dead hang/i, muscle: "forearms" },
  { pattern: /(leg|ham) curl/i, muscle: "hamstrings" },
  { pattern: /curl/i, muscle: "biceps" }, // last of the curls: the specific ones are already claimed
  { pattern: /triceps|skull crusher|jm press|dip|close-grip bench/i, muscle: "triceps" },
  { pattern: /flye|pec deck|bench press|incline press|chest press/i, muscle: "chest" },
  { pattern: /pulldown|pull-up|row/i, muscle: "back" },
  { pattern: /crunch|dragon flag|leg raise/i, muscle: "abs" },
  { pattern: /abduction/i, muscle: "abductors" },
  { pattern: /calf|calve/i, muscle: "calves" },
  { pattern: /hip thrust|hyperextension/i, muscle: "glutes" },
  { pattern: /rdl|ham curl|leg curl|seated cable deadlift/i, muscle: "hamstrings" },
  { pattern: /leg extension|sissy squat|reverse nordic/i, muscle: "quads" },
  { pattern: /squat|lunge|leg press/i, muscle: "quads" },
];

export function classifyMuscle(exerciseName: string): MuscleGroup | null {
  for (const { pattern, muscle } of MUSCLE_RULES) {
    if (pattern.test(exerciseName)) return muscle;
  }
  return null;
}

export type VolumeBandName = "low" | "moderate" | "high";

export interface VolumeBands {
  low: [number, number];
  moderate: [number, number];
  high: [number, number];
}

/**
 * Min-Max is deliberately low volume (1-2 hard sets per exercise), so the target band is the
 * program's own low-volume band. A generic tracker's default would paint every muscle red
 * every single week and be wrong every time.
 */
export const MIN_MAX_VOLUME_BANDS: VolumeBands = {
  low: [2, 8],
  moderate: [8, 15],
  high: [15, 30],
};

export interface HardSet {
  exerciseName: string;
  isWarmup: boolean;
}

export function weeklyHardSetsByMuscle(sets: HardSet[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const set of sets) {
    if (set.isWarmup) continue;
    const muscle = classifyMuscle(set.exerciseName);
    if (!muscle) continue;
    counts[muscle] = (counts[muscle] ?? 0) + 1;
  }
  return counts;
}

export type VolumeVerdict = "under" | "in_band" | "over";

export function classifyVolume(hardSets: number, band: [number, number] = MIN_MAX_VOLUME_BANDS.low): VolumeVerdict {
  if (hardSets < band[0]) return "under";
  if (hardSets > band[1]) return "over";
  return "in_band";
}

export interface LibraryExercise {
  id: string;
  name: string;
  primaryMuscles: string[];
  equipment: string | null;
  images: string[];
}

/** Nippard's naming won't line up with any public database, so both sides get flattened to the
 * same vocabulary before comparison: abbreviations expanded, parentheticals dropped, punctuation
 * normalised. "DB Incline Press" and "Dumbbell Incline Press" have to collide. */
const ABBREVIATIONS: [RegExp, string][] = [
  [/\bdb\b/g, "dumbbell"],
  [/\bbb\b/g, "barbell"],
  [/\bez[- ]?bar\b/g, "e-z bar"],
  [/\brdl\b/g, "romanian deadlift"],
  [/\bohp\b/g, "overhead press"],
  [/\bt[- ]bar\b/g, "t bar"],
  [/\b1[- ]arm\b/g, "single arm"],
  [/\bone[- ]arm\b/g, "single arm"],
  [/\bflye?s?\b/g, "fly"],
  [/\bpressdown\b/g, "pushdown"],
  [/\bcalve\b/g, "calf"],
];

export function normaliseExerciseName(raw: string): string {
  let name = raw.toLowerCase();
  name = name.replace(/\([^)]*\)/g, " "); // strip parentheticals: "Squat (Your Choice)" -> "squat"
  name = name.replace(/[°º]/g, " ");
  name = name.replace(/[^a-z0-9\s-]/g, " ");
  for (const [pattern, replacement] of ABBREVIATIONS) {
    name = name.replace(pattern, replacement);
  }
  name = name.replace(/[-]/g, " ");
  return name.replace(/\s+/g, " ").trim();
}

function trigrams(value: string): Set<string> {
  const padded = `  ${value} `;
  const grams = new Set<string>();
  for (let i = 0; i < padded.length - 2; i++) {
    grams.add(padded.slice(i, i + 3));
  }
  return grams;
}

/** Dice coefficient over character trigrams — tolerant of word order and small spelling drift,
 * which is what separates "Chest-Supported DB Row" from "Dumbbell Chest Supported Row". */
export function similarity(a: string, b: string): number {
  const left = normaliseExerciseName(a);
  const right = normaliseExerciseName(b);
  if (left === right) return 1;
  if (!left || !right) return 0;

  const gramsA = trigrams(left);
  const gramsB = trigrams(right);
  let shared = 0;
  for (const gram of gramsA) {
    if (gramsB.has(gram)) shared++;
  }
  return (2 * shared) / (gramsA.size + gramsB.size);
}

/**
 * Trigram similarity is blind to antonyms: "Hip Abduction" and "Hip Adduction" differ by one
 * letter and score 0.85, but they're opposite movements working opposite muscles. Any pair that
 * straddles one of these distinctions is rejected outright, whatever it scores.
 */
const OPPOSING_TERMS: [string, string][] = [
  ["abduction", "adduction"],
  ["incline", "decline"],
  ["close grip", "wide grip"],
  ["curl", "extension"],
  ["front", "rear"],
  ["pronated", "supinated"],
  ["push", "pull"],
];

/** Modifiers that flip which muscle the movement trains, so presence has to match on both sides. */
const MUST_MATCH_MODIFIERS = ["reverse"];

export function hasConflictingTerms(a: string, b: string): boolean {
  const left = normaliseExerciseName(a);
  const right = normaliseExerciseName(b);

  for (const [first, second] of OPPOSING_TERMS) {
    if ((left.includes(first) && right.includes(second)) || (left.includes(second) && right.includes(first))) {
      return true;
    }
  }
  for (const modifier of MUST_MATCH_MODIFIERS) {
    if (left.includes(modifier) !== right.includes(modifier)) return true;
  }
  return false;
}

export interface MatchResult {
  library: LibraryExercise;
  score: number;
}

/** A confidently wrong image is worse than no image, so the bar is deliberately high and
 * anything below it is left for the manual mapping screen. */
export const AUTO_MATCH_THRESHOLD = 0.85;

export function bestMatch(name: string, library: LibraryExercise[]): MatchResult | null {
  let best: MatchResult | null = null;
  for (const candidate of library) {
    const score = similarity(name, candidate.name);
    if (!best || score > best.score) best = { library: candidate, score };
  }
  return best;
}

export function autoMatch(name: string, library: LibraryExercise[]): MatchResult | null {
  let best: MatchResult | null = null;
  for (const candidate of library) {
    if (hasConflictingTerms(name, candidate.name)) continue;
    const score = similarity(name, candidate.name);
    if (!best || score > best.score) best = { library: candidate, score };
  }
  return best && best.score >= AUTO_MATCH_THRESHOLD ? best : null;
}

export function searchLibrary(query: string, library: LibraryExercise[], limit = 20): MatchResult[] {
  const normalised = normaliseExerciseName(query);
  if (!normalised) return [];
  return library
    .map((candidate) => ({ library: candidate, score: similarity(query, candidate.name) }))
    .filter((result) => result.score > 0.2 || normaliseExerciseName(result.library.name).includes(normalised))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

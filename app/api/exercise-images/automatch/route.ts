import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadExerciseLibrary } from "@/lib/exercise-library";
import { autoMatch } from "@/lib/exercise-matching";

/** Runs tier-1 auto-matching over every imported exercise. Manual mappings are never
 * overwritten — the ten minutes spent resolving names by hand outrank a fuzzy guess. */
export async function POST() {
  const library = loadExerciseLibrary();
  if (library.length === 0) {
    return NextResponse.json(
      { error: "Exercise library not found. Run `npm run fetch:exercises` first." },
      { status: 412 }
    );
  }

  const exercises = await prisma.exercise.findMany({ include: { imageMapping: true } });

  let matched = 0;
  let skippedManual = 0;
  const unmatched: string[] = [];

  for (const exercise of exercises) {
    if (exercise.imageMapping?.isManual) {
      skippedManual++;
      continue;
    }

    const match = autoMatch(exercise.name, library);
    if (!match) {
      unmatched.push(exercise.name);
      continue;
    }

    await prisma.exerciseImageMapping.upsert({
      where: { exerciseId: exercise.id },
      create: {
        exerciseId: exercise.id,
        source: "FREE_EXERCISE_DB",
        externalId: match.library.id,
        imagePaths: JSON.stringify(match.library.images),
        licence: "Public domain",
        matchScore: match.score,
        isManual: false,
      },
      update: {
        source: "FREE_EXERCISE_DB",
        externalId: match.library.id,
        imagePaths: JSON.stringify(match.library.images),
        licence: "Public domain",
        matchScore: match.score,
        isManual: false,
      },
    });
    matched++;
  }

  return NextResponse.json({
    report: { total: exercises.length, matched, skippedManual, unmatchedCount: unmatched.length, unmatched },
  });
}

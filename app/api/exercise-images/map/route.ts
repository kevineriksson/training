import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { findLibraryExercise } from "@/lib/exercise-library";

interface MapBody {
  exerciseId: string;
  libraryId: string | null; // null clears the mapping
}

export async function POST(request: Request) {
  const body = (await request.json()) as MapBody;
  if (!body.exerciseId) {
    return NextResponse.json({ error: "Expected { exerciseId, libraryId }." }, { status: 400 });
  }

  if (body.libraryId === null) {
    await prisma.exerciseImageMapping.deleteMany({ where: { exerciseId: body.exerciseId } });
    return NextResponse.json({ cleared: true });
  }

  const libraryExercise = findLibraryExercise(body.libraryId);
  if (!libraryExercise) {
    return NextResponse.json({ error: `Unknown library exercise ${body.libraryId}.` }, { status: 404 });
  }

  const data = {
    source: "FREE_EXERCISE_DB" as const,
    externalId: libraryExercise.id,
    imagePaths: JSON.stringify(libraryExercise.images),
    licence: "Public domain",
    matchScore: null,
    isManual: true, // survives re-import and never gets clobbered by auto-matching
  };

  const mapping = await prisma.exerciseImageMapping.upsert({
    where: { exerciseId: body.exerciseId },
    create: { exerciseId: body.exerciseId, ...data },
    update: data,
  });

  return NextResponse.json({ mapping });
}

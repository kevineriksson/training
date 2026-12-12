import { NextResponse } from "next/server";
import { loadExerciseLibrary } from "@/lib/exercise-library";
import { searchLibrary } from "@/lib/exercise-matching";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q") ?? "";
  const results = searchLibrary(query, loadExerciseLibrary(), 12).map((r) => ({
    id: r.library.id,
    name: r.library.name,
    images: r.library.images,
    primaryMuscles: r.library.primaryMuscles,
    score: r.score,
  }));
  return NextResponse.json({ results });
}

import fs from "fs";
import path from "path";
import type { LibraryExercise } from "@/lib/exercise-matching";

const LIBRARY_PATH = path.join(process.cwd(), "data", "exercise-library.json");

let cached: LibraryExercise[] | null = null;

/** Returns an empty library rather than throwing when the fetch script hasn't been run —
 * the app has to stay usable without images. */
export function loadExerciseLibrary(): LibraryExercise[] {
  if (cached) return cached;
  if (!fs.existsSync(LIBRARY_PATH)) return [];
  cached = JSON.parse(fs.readFileSync(LIBRARY_PATH, "utf8")) as LibraryExercise[];
  return cached;
}

export function findLibraryExercise(id: string): LibraryExercise | undefined {
  return loadExerciseLibrary().find((e) => e.id === id);
}

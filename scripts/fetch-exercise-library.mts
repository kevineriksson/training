/**
 * Vendors the free-exercise-db catalogue (public domain) into data/exercise-library.json.
 *
 * Only the JSON is fetched up front — images are vendored lazily by /api/exercise-image the
 * first time one is actually shown, so we store the ~90 exercises this program uses rather than
 * all 873. Nothing is ever hotlinked at render time; images are always served from our origin.
 */
import fs from "fs";
import path from "path";

const SOURCE = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json";
const OUTPUT = path.join(process.cwd(), "data", "exercise-library.json");

interface RawExercise {
  id: string;
  name: string;
  primaryMuscles?: string[];
  secondaryMuscles?: string[];
  equipment?: string | null;
  images?: string[];
}

async function main() {
  console.log(`Fetching ${SOURCE} …`);
  const res = await fetch(SOURCE);
  if (!res.ok) throw new Error(`Fetch failed: ${res.status} ${res.statusText}`);

  const raw = (await res.json()) as RawExercise[];
  const library = raw.map((e) => ({
    id: e.id,
    name: e.name,
    primaryMuscles: e.primaryMuscles ?? [],
    equipment: e.equipment ?? null,
    images: e.images ?? [],
  }));

  fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
  fs.writeFileSync(OUTPUT, JSON.stringify(library, null, 2));
  console.log(`Wrote ${library.length} exercises to ${path.relative(process.cwd(), OUTPUT)}.`);
  console.log("Licence: public domain (free-exercise-db). No attribution required.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

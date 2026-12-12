import { prisma } from "@/lib/prisma";
import { loadExerciseLibrary } from "@/lib/exercise-library";
import { ExerciseImageMapper, type MappableExercise } from "@/components/exercise-image-mapper";

export const dynamic = "force-dynamic";

export default async function ExerciseImagesPage() {
  const [exercises, library] = await Promise.all([
    prisma.exercise.findMany({ orderBy: { name: "asc" }, include: { imageMapping: true } }),
    Promise.resolve(loadExerciseLibrary()),
  ]);

  const mappable: MappableExercise[] = exercises.map((e) => ({
    id: e.id,
    name: e.name,
    mapping: e.imageMapping
      ? {
          externalId: e.imageMapping.externalId,
          imagePaths: JSON.parse(e.imageMapping.imagePaths) as string[],
          matchScore: e.imageMapping.matchScore,
          isManual: e.imageMapping.isManual,
        }
      : null,
  }));

  return <ExerciseImageMapper exercises={mappable} libraryAvailable={library.length > 0} librarySize={library.length} />;
}

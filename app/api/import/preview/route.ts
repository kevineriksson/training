import { NextResponse } from "next/server";
import { parseWorkbook } from "@/lib/import/minmax";

export async function POST(request: Request) {
  const formData = await request.formData();
  const file = formData.get("file");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Expected a file field named 'file'." }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());

  let parsed;
  try {
    parsed = parseWorkbook(buffer);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 422 });
  }

  const uniqueExerciseNames = new Set<string>();
  for (const week of parsed.weeks) {
    for (const day of week.days) {
      for (const p of day.prescriptions) {
        uniqueExerciseNames.add(p.exerciseName);
        if (p.sub1Name) uniqueExerciseNames.add(p.sub1Name);
        if (p.sub2Name) uniqueExerciseNames.add(p.sub2Name);
      }
    }
  }

  return NextResponse.json({
    parsed,
    summary: {
      weeksFound: parsed.weeksTotal,
      daysFound: parsed.weeks.reduce((sum, w) => sum + w.days.length, 0),
      exercisesFound: parsed.weeks.reduce((sum, w) => sum + w.days.reduce((s, d) => s + d.prescriptions.length, 0), 0),
      uniqueExerciseCount: uniqueExerciseNames.size,
      notesPreview: parsed.notes.slice(0, 400),
    },
  });
}

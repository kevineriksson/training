import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { epley1RM } from "@/lib/formulas";

interface SetLogBody {
  id: string;
  sessionId: string;
  prescriptionId?: string | null;
  exerciseId: string;
  setIndex: number;
  weightKg: number;
  reps: number;
  actualRir?: number;
  isWarmup?: boolean;
  isDropSet?: boolean;
  dropIndex?: number;
  holdSeconds?: number;
  notes?: string;
}

async function detectSetPRs(exerciseId: string, weightKg: number, reps: number, e1rm: number, date: string, sessionId: string) {
  const bestE1rm = await prisma.personalRecord.findFirst({
    where: { exerciseId, kind: "E1RM" },
    orderBy: { value: "desc" },
  });
  if (!bestE1rm || e1rm > bestE1rm.value) {
    await prisma.personalRecord.create({ data: { exerciseId, kind: "E1RM", value: e1rm, reps, date, sessionId } });
  }

  const bestForReps = await prisma.personalRecord.findFirst({
    where: { exerciseId, kind: "WEIGHT_FOR_REPS", reps },
    orderBy: { value: "desc" },
  });
  if (!bestForReps || weightKg > bestForReps.value) {
    await prisma.personalRecord.create({ data: { exerciseId, kind: "WEIGHT_FOR_REPS", value: weightKg, reps, date, sessionId } });
  }
}

export async function POST(request: Request) {
  const body = (await request.json()) as SetLogBody;
  if (!body.id || !body.sessionId || !body.exerciseId) {
    return NextResponse.json({ error: "Expected { id, sessionId, exerciseId, setIndex, weightKg, reps }." }, { status: 400 });
  }

  const e1rm = epley1RM(body.weightKg, body.reps);

  const setLog = await prisma.setLog.upsert({
    where: { id: body.id },
    create: {
      id: body.id,
      sessionId: body.sessionId,
      prescriptionId: body.prescriptionId ?? undefined,
      exerciseId: body.exerciseId,
      setIndex: body.setIndex,
      weightKg: body.weightKg,
      reps: body.reps,
      actualRir: body.actualRir,
      isWarmup: body.isWarmup ?? false,
      isDropSet: body.isDropSet ?? false,
      dropIndex: body.dropIndex,
      holdSeconds: body.holdSeconds,
      e1rm,
      notes: body.notes,
    },
    update: {
      weightKg: body.weightKg,
      reps: body.reps,
      actualRir: body.actualRir,
      e1rm,
    },
  });

  if (!body.isWarmup) {
    const session = await prisma.workoutSession.findUniqueOrThrow({ where: { id: body.sessionId } });
    await detectSetPRs(body.exerciseId, body.weightKg, body.reps, e1rm, session.date, session.id);
  }

  return NextResponse.json({ setLog });
}

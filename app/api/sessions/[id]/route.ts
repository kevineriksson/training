import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

interface PatchBody {
  endedAt?: string;
  sessionRpe?: number;
  bodyweightKg?: number;
  wasSkipped?: boolean;
  skipReason?: string;
}

async function detectSessionVolumePRs(sessionId: string, date: string) {
  const setLogs = await prisma.setLog.findMany({ where: { sessionId, isWarmup: false } });
  const volumeByExercise = new Map<string, number>();
  for (const s of setLogs) {
    volumeByExercise.set(s.exerciseId, (volumeByExercise.get(s.exerciseId) ?? 0) + s.weightKg * s.reps);
  }

  for (const [exerciseId, volume] of volumeByExercise) {
    const best = await prisma.personalRecord.findFirst({
      where: { exerciseId, kind: "SESSION_VOLUME" },
      orderBy: { value: "desc" },
    });
    if (!best || volume > best.value) {
      await prisma.personalRecord.create({
        data: { exerciseId, kind: "SESSION_VOLUME", value: volume, date, sessionId },
      });
    }
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await request.json()) as PatchBody;

  const session = await prisma.workoutSession.update({
    where: { id },
    data: {
      endedAt: body.endedAt ? new Date(body.endedAt) : undefined,
      sessionRpe: body.sessionRpe,
      bodyweightKg: body.bodyweightKg,
      wasSkipped: body.wasSkipped,
      skipReason: body.skipReason,
    },
  });

  if (body.endedAt) {
    await detectSessionVolumePRs(session.id, session.date);
  }

  return NextResponse.json({ session });
}

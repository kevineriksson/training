import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

interface SessionUpsertBody {
  id: string;
  date: string;
  programDayId?: string | null;
  startedAt?: string;
}

export async function POST(request: Request) {
  const body = (await request.json()) as SessionUpsertBody;
  if (!body.id || !body.date) {
    return NextResponse.json({ error: "Expected { id, date }." }, { status: 400 });
  }

  const session = await prisma.workoutSession.upsert({
    where: { id: body.id },
    create: {
      id: body.id,
      date: body.date,
      programDayId: body.programDayId ?? undefined,
      startedAt: body.startedAt ? new Date(body.startedAt) : new Date(),
    },
    update: {}, // idempotent: re-sending the same create is a no-op, never clobbers later progress
  });

  return NextResponse.json({ session });
}

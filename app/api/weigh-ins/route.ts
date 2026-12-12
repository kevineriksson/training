import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const weighIns = await prisma.weighIn.findMany({ orderBy: { date: "asc" } });
  return NextResponse.json({ weighIns });
}

export async function POST(request: Request) {
  const body = await request.json();
  const { date, weightKg, bodyFatPct, notes } = body as {
    date: string;
    weightKg: number;
    bodyFatPct?: number;
    notes?: string;
  };

  if (!date || typeof weightKg !== "number") {
    return NextResponse.json({ error: "Expected { date, weightKg }." }, { status: 400 });
  }

  const weighIn = await prisma.weighIn.upsert({
    where: { date },
    create: { date, weightKg, bodyFatPct, notes },
    update: { weightKg, bodyFatPct, notes },
  });

  return NextResponse.json({ weighIn });
}

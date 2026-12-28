import { NextResponse } from "next/server";
import { format } from "date-fns";
import { prisma } from "@/lib/prisma";
import { buildReview, weekStartFor } from "@/lib/review";

export async function GET(request: Request) {
  const weekParam = new URL(request.url).searchParams.get("week");
  const weekStartDate = weekParam ?? weekStartFor(format(new Date(), "yyyy-MM-dd"));
  const review = await buildReview(weekStartDate);
  return NextResponse.json({ review });
}

interface SaveBody {
  weekStartDate: string;
  wins?: string;
  friction?: string;
  notes?: string;
}

/** Saves the three answers alongside the week's numbers. */
export async function POST(request: Request) {
  const body = (await request.json()) as SaveBody;
  if (!body.weekStartDate) {
    return NextResponse.json({ error: "Expected { weekStartDate }." }, { status: 400 });
  }

  const review = await buildReview(body.weekStartDate);

  const data = {
    // Share of planned sessions done. Null when the week had none planned.
    adherenceScore: review.consistency.score,
    trendWeightDeltaKg: review.trend.deltaKg,
    sessionsDone: review.consistency.week.done,
    sessionsPlanned: review.consistency.week.planned,
    runsDone: review.running.runsDone,
    runsPlanned: review.running.runsPlanned,
    kmTotal: review.running.km,
    wins: body.wins,
    friction: body.friction,
    notes: body.notes,
  };

  const saved = await prisma.weeklyReview.upsert({
    where: { weekStartDate: body.weekStartDate },
    create: { weekStartDate: body.weekStartDate, ...data },
    update: data,
  });

  return NextResponse.json({ saved });
}

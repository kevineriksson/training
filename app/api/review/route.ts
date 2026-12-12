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
  applyAdjustment?: boolean;
}

/** Saves the three answers and, when asked, writes the recommended target as a new period. */
export async function POST(request: Request) {
  const body = (await request.json()) as SaveBody;
  if (!body.weekStartDate) {
    return NextResponse.json({ error: "Expected { weekStartDate }." }, { status: 400 });
  }

  const review = await buildReview(body.weekStartDate);
  let appliedKcal: number | null = null;

  if (body.applyAdjustment) {
    const rec = review.recommendation;
    if (!rec || rec.proposedKcal === null || rec.deltaKcal === 0) {
      return NextResponse.json({ error: "There's no calorie adjustment to apply this week." }, { status: 409 });
    }

    const currentPeriod = await prisma.targetPeriod.findFirst({ orderBy: { effectiveFrom: "desc" } });
    if (!currentPeriod) {
      return NextResponse.json({ error: "No target set yet — set one before applying an adjustment." }, { status: 409 });
    }

    // Protein and fat hold; carbs absorb the change, per §7.4.
    const proposedKcal = rec.proposedKcal;
    const carbsG = Math.max(0, (proposedKcal - 4 * currentPeriod.proteinG - 9 * currentPeriod.fatG) / 4);
    await prisma.targetPeriod.create({
      data: {
        // Effective from the day after the reviewed week, so the reviewed days keep their target.
        effectiveFrom: format(new Date(), "yyyy-MM-dd"),
        kcal: proposedKcal,
        proteinG: currentPeriod.proteinG,
        carbsG,
        fatG: currentPeriod.fatG,
        weeklyWeightChangeKg: review.trend.deltaKg ?? undefined,
        note: `Weekly review ${body.weekStartDate}: ${rec.message}`,
      },
    });
    appliedKcal = proposedKcal;
  }

  const data = {
    adherenceScore: review.adherence.score,
    avgKcal: review.nutrition.avgKcal,
    avgProteinG: review.nutrition.avgProteinG,
    trendWeightDeltaKg: review.trend.deltaKg,
    estimatedTdee: review.energy.adaptiveTdee,
    sessionsDone: review.training.sessionsDone,
    sessionsPlanned: review.training.sessionsPlanned,
    runsDone: review.running.runsDone,
    runsPlanned: review.running.runsPlanned,
    kmTotal: review.running.km,
    wins: body.wins,
    friction: body.friction,
    notes: body.notes,
    adjustmentApplied: body.applyAdjustment ?? false,
  };

  const saved = await prisma.weeklyReview.upsert({
    where: { weekStartDate: body.weekStartDate },
    create: { weekStartDate: body.weekStartDate, ...data },
    update: data,
  });

  return NextResponse.json({ saved, appliedKcal });
}

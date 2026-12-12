import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { estKcalRunning, paceSecPerKm, trainingLoad } from "@/lib/formulas";
import { PROFILE } from "@/lib/nutrition-day";

const RUN_TYPES = ["easy", "long", "tempo", "intervals", "recovery"] as const;
type RunType = (typeof RUN_TYPES)[number];

export async function GET() {
  const runs = await prisma.run.findMany({ orderBy: { date: "desc" } });
  return NextResponse.json({ runs });
}

interface RunBody {
  id?: string;
  date: string;
  type: RunType;
  distanceM?: number;
  durationS?: number;
  avgHr?: number;
  maxHr?: number;
  rpe?: number;
  shoes?: string;
  notes?: string;
  wasSkipped?: boolean;
  skipReason?: string;
}

export async function POST(request: Request) {
  const body = (await request.json()) as RunBody;

  if (!body.date || !body.type) {
    return NextResponse.json({ error: "Expected { date, type }." }, { status: 400 });
  }
  if (!RUN_TYPES.includes(body.type)) {
    return NextResponse.json({ error: `Unknown run type ${body.type}.` }, { status: 400 });
  }

  const skipped = body.wasSkipped ?? false;
  if (skipped && !body.skipReason) {
    // Same rule as sessions: a skip without a reason teaches nothing six weeks from now.
    return NextResponse.json({ error: "A skipped run needs a reason." }, { status: 400 });
  }
  if (!skipped) {
    if (!body.distanceM || body.distanceM <= 0 || !body.durationS || body.durationS <= 0) {
      return NextResponse.json({ error: "A logged run needs a distance and a duration." }, { status: 400 });
    }
  }

  const latestWeighIn = await prisma.weighIn.findFirst({ orderBy: { date: "desc" } });
  const weightKg = latestWeighIn?.weightKg ?? PROFILE.fallbackWeightKg;

  // Computed on write so history stays consistent even if bodyweight changes later.
  const computed = skipped
    ? { paceSecPerKm: null, estKcal: null, trainingLoad: null }
    : {
        paceSecPerKm: paceSecPerKm(body.durationS!, body.distanceM!),
        estKcal: estKcalRunning(weightKg, body.distanceM!),
        trainingLoad: body.rpe ? trainingLoad(body.rpe, body.durationS! / 60) : null,
      };

  const data = {
    date: body.date,
    type: body.type,
    distanceM: body.distanceM ?? 0,
    durationS: body.durationS ?? 0,
    avgHr: body.avgHr,
    maxHr: body.maxHr,
    rpe: body.rpe,
    shoes: body.shoes,
    notes: body.notes,
    wasSkipped: skipped,
    skipReason: body.skipReason,
    ...computed,
  };

  const run = body.id
    ? await prisma.run.update({ where: { id: body.id }, data })
    : await prisma.run.create({ data });

  return NextResponse.json({ run });
}

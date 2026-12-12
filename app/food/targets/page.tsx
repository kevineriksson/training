import { prisma } from "@/lib/prisma";
import { cycledTarget } from "@/lib/nutrition";
import { deriveStartingTarget } from "@/lib/nutrition-day";
import { TargetsManager } from "@/components/targets-manager";

export const dynamic = "force-dynamic";

export default async function TargetsPage() {
  const [periods, suggestion] = await Promise.all([
    prisma.targetPeriod.findMany({ orderBy: { effectiveFrom: "desc" } }),
    deriveStartingTarget(),
  ]);

  const current = periods[0] ?? null;
  const cycling = current
    ? {
        training: cycledTarget({ ...current, effectiveFrom: current.effectiveFrom }, "training"),
        rest: cycledTarget({ ...current, effectiveFrom: current.effectiveFrom }, "rest"),
      }
    : null;

  return (
    <TargetsManager
      periods={periods.map((p) => ({
        id: p.id,
        effectiveFrom: p.effectiveFrom,
        kcal: p.kcal,
        proteinG: p.proteinG,
        carbsG: p.carbsG,
        fatG: p.fatG,
        note: p.note,
      }))}
      suggestion={suggestion}
      cycling={cycling}
    />
  );
}

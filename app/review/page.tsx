import { format, parseISO, subWeeks, addWeeks } from "date-fns";
import { buildReview, weekStartFor, currentBodyweight, targetLossBand } from "@/lib/review";
import { WeeklyReview } from "@/components/weekly-review";

export const dynamic = "force-dynamic";

export default async function ReviewPage({ searchParams }: PageProps<"/review">) {
  const params = await searchParams;
  const weekParam = typeof params.week === "string" ? params.week : null;
  const weekStartDate = weekParam ?? weekStartFor(format(new Date(), "yyyy-MM-dd"));

  const [review, weightKg] = await Promise.all([buildReview(weekStartDate), currentBodyweight()]);
  const band = targetLossBand(weightKg);

  return (
    <WeeklyReview
      review={review}
      lossBand={band}
      previousWeek={format(subWeeks(parseISO(weekStartDate), 1), "yyyy-MM-dd")}
      nextWeek={format(addWeeks(parseISO(weekStartDate), 1), "yyyy-MM-dd")}
    />
  );
}

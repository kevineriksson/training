import { format } from "date-fns";
import { diaryForDate, targetsForDate } from "@/lib/nutrition-day";
import { DiaryView } from "@/components/diary-view";

export const dynamic = "force-dynamic";

export default async function FoodPage({ searchParams }: PageProps<"/food">) {
  const params = await searchParams;
  const dateParam = typeof params.date === "string" ? params.date : null;
  const date = dateParam ?? format(new Date(), "yyyy-MM-dd");

  const [diary, targets] = await Promise.all([diaryForDate(date), targetsForDate(date)]);

  return (
    <DiaryView
      date={date}
      entries={diary.entries}
      totals={diary.totals}
      target={targets.effective}
      dayType={targets.dayType}
    />
  );
}

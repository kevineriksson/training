import { addDays, format, parseISO } from "date-fns";
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/lib/generated/prisma/client";
import { resolveDatabaseUrl } from "@/lib/database-url";
import { epley1RM } from "@/lib/formulas";

const connectionString = resolveDatabaseUrl();
if (!connectionString) throw new Error("No database connection string. Set DATABASE_URL or connect Supabase.");
const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

const DAYS = 84; // 12 weeks, so every chart has a full block to render before real data exists
const START_WEIGHT_KG = 83.5;
const WEEKLY_LOSS_KG = 0.45; // middle of the §7.4 target band at 82kg
const MISSED_DAY_CHANCE = 0.15; // occasional missed weigh-ins are realistic, not every day gets logged
const SKIP_SESSION_CHANCE = 0.1;
const SKIP_REASONS = ["Time", "Fatigue", "Illness", "Travel", "Motivation", "Injury"];

// Plausible starting loads keyed by exercise-name pattern, so seeded numbers aren't nonsense.
const STARTING_LOAD_RULES: { pattern: RegExp; kg: number }[] = [
  { pattern: /squat|leg press|rdl|hip thrust/i, kg: 90 },
  { pattern: /incline press|bench press|chest press/i, kg: 70 },
  { pattern: /row|pulldown|pull-up/i, kg: 60 },
  { pattern: /shrug|leg curl|leg extension|calf/i, kg: 45 },
  { pattern: /curl|triceps|lateral raise|flye|pec deck|y-raise|crunch|abduction/i, kg: 18 },
];

function startingLoad(exerciseName: string): number {
  return STARTING_LOAD_RULES.find((r) => r.pattern.test(exerciseName))?.kg ?? 25;
}

async function seedDemoWeighIns() {
  const today = new Date();
  let count = 0;
  for (let i = DAYS - 1; i >= 0; i--) {
    if (Math.random() < MISSED_DAY_CHANCE) continue;
    const date = format(addDays(today, -i), "yyyy-MM-dd");
    const daysElapsed = DAYS - 1 - i;
    const trendComponent = START_WEIGHT_KG - (WEEKLY_LOSS_KG / 7) * daysElapsed;
    const dailyNoise = (Math.random() - 0.5) * 0.8; // scale noise realistically around the trend
    const weightKg = Math.round((trendComponent + dailyNoise) * 10) / 10;
    await prisma.weighIn.upsert({ where: { date }, create: { date, weightKg }, update: { weightKg } });
    count++;
  }
  console.log(`Seeded ${count} demo weigh-ins over the last ${DAYS} days.`);
}

async function seedDemoSessions() {
  const program = await prisma.program.findFirst({ orderBy: { importedAt: "desc" } });
  if (!program) {
    console.log("No program imported — skipping demo sessions. Import your spreadsheet first.");
    return;
  }

  const days = await prisma.programDay.findMany({
    where: { programWeek: { programId: program.id } },
    include: { programWeek: true, prescriptions: { include: { exercise: true }, orderBy: { orderIndex: "asc" } } },
  });

  const today = new Date();
  const bestE1rm = new Map<string, number>();
  let sessionCount = 0;
  let setCount = 0;

  // Walk the last 12 weeks of the program as if they'd already been trained.
  for (let i = DAYS - 1; i >= 0; i--) {
    const date = format(addDays(today, -i), "yyyy-MM-dd");
    const daysElapsed = DAYS - 1 - i;
    const weekNumber = Math.floor(daysElapsed / 7) + 1;
    const dayIndex = (daysElapsed % 7) + 1;

    const day = days.find((d) => d.programWeek.weekNumber === weekNumber && d.dayIndex === dayIndex);
    if (!day || day.isRestDay) continue;

    const wasSkipped = Math.random() < SKIP_SESSION_CHANCE;
    const session = await prisma.workoutSession.create({
      data: {
        date,
        programDayId: day.id,
        startedAt: parseISO(`${date}T07:00:00.000Z`),
        endedAt: wasSkipped ? null : parseISO(`${date}T08:10:00.000Z`),
        wasSkipped,
        skipReason: wasSkipped ? SKIP_REASONS[Math.floor(Math.random() * SKIP_REASONS.length)] : null,
        sessionRpe: wasSkipped ? null : 7 + Math.round(Math.random()),
      },
    });
    sessionCount++;
    if (wasSkipped) continue;

    for (const p of day.prescriptions) {
      const base = startingLoad(p.exercise.name);
      // Roughly 1.5% load progression per week, so e1RM charts trend up over the block.
      const progressed = base * (1 + 0.015 * (weekNumber - 1));
      const load = Math.round((progressed + (Math.random() - 0.5) * 2) / 2.5) * 2.5;

      for (let setIndex = 0; setIndex < p.workingSets; setIndex++) {
        const repLow = p.repLow ?? 8;
        const repHigh = p.repHigh ?? repLow;
        const reps = repLow + Math.floor(Math.random() * (repHigh - repLow + 1));
        const e1rm = epley1RM(load, reps);
        const prescribedRir = setIndex === 0 ? p.rirSet1 : p.rirSet2 ?? p.rirSet1;

        await prisma.setLog.create({
          data: {
            sessionId: session.id,
            prescriptionId: p.id,
            exerciseId: p.exerciseId,
            setIndex,
            weightKg: load,
            reps,
            // Real logging drifts a little above the prescription — that gap is the point of §10.3.
            actualRir: Math.max(0, prescribedRir + (Math.random() < 0.25 ? 1 : 0)),
            e1rm,
          },
        });
        setCount++;

        if (e1rm > (bestE1rm.get(p.exerciseId) ?? 0)) {
          bestE1rm.set(p.exerciseId, e1rm);
          await prisma.personalRecord.create({
            data: { exerciseId: p.exerciseId, kind: "E1RM", value: e1rm, reps, date, sessionId: session.id },
          });
        }
      }
    }
  }

  console.log(`Seeded ${sessionCount} demo sessions and ${setCount} set logs.`);
}

// A small, realistic pantry — enough that the diary and planner are usable immediately.
const DEMO_FOODS = [
  { name: "Chicken breast", servingGrams: 150, kcalPer100g: 165, proteinPer100g: 31, carbsPer100g: 0, fatPer100g: 3.6, fiberPer100g: 0, isFavourite: true },
  { name: "Rolled oats", servingGrams: 80, kcalPer100g: 379, proteinPer100g: 13.2, carbsPer100g: 67.7, fatPer100g: 6.5, fiberPer100g: 10.1, isFavourite: true },
  { name: "Whey protein", servingGrams: 30, kcalPer100g: 390, proteinPer100g: 80, carbsPer100g: 6, fatPer100g: 5, fiberPer100g: 0, isFavourite: true },
  { name: "White rice, cooked", servingGrams: 250, kcalPer100g: 130, proteinPer100g: 2.7, carbsPer100g: 28, fatPer100g: 0.3, fiberPer100g: 0.4, isFavourite: true },
  { name: "Skyr, plain", servingGrams: 200, kcalPer100g: 63, proteinPer100g: 11, carbsPer100g: 4, fatPer100g: 0.2, fiberPer100g: 0, isFavourite: true },
  { name: "Salmon fillet", servingGrams: 150, kcalPer100g: 208, proteinPer100g: 20, carbsPer100g: 0, fatPer100g: 13, fiberPer100g: 0 },
  { name: "Eggs", servingGrams: 120, kcalPer100g: 143, proteinPer100g: 12.6, carbsPer100g: 0.7, fatPer100g: 9.5, fiberPer100g: 0, isFavourite: true },
  { name: "Sweet potato", servingGrams: 250, kcalPer100g: 86, proteinPer100g: 1.6, carbsPer100g: 20, fatPer100g: 0.1, fiberPer100g: 3 },
  { name: "Broccoli", servingGrams: 200, kcalPer100g: 34, proteinPer100g: 2.8, carbsPer100g: 7, fatPer100g: 0.4, fiberPer100g: 2.6 },
  { name: "Olive oil", servingGrams: 15, kcalPer100g: 884, proteinPer100g: 0, carbsPer100g: 0, fatPer100g: 100, fiberPer100g: 0 },
  { name: "Almonds", servingGrams: 30, kcalPer100g: 579, proteinPer100g: 21, carbsPer100g: 22, fatPer100g: 50, fiberPer100g: 12.5 },
  { name: "Banana", servingGrams: 120, kcalPer100g: 89, proteinPer100g: 1.1, carbsPer100g: 23, fatPer100g: 0.3, fiberPer100g: 2.6, isFavourite: true },
  { name: "Rye bread", servingGrams: 60, kcalPer100g: 259, proteinPer100g: 8.5, carbsPer100g: 48, fatPer100g: 3.3, fiberPer100g: 5.8 },
  { name: "Lean beef mince 5%", servingGrams: 150, kcalPer100g: 137, proteinPer100g: 21, carbsPer100g: 0, fatPer100g: 5, fiberPer100g: 0 },
];

async function seedDemoFoodsAndDiary() {
  for (const food of DEMO_FOODS) {
    const existing = await prisma.food.findFirst({ where: { name: food.name } });
    if (!existing) await prisma.food.create({ data: food });
  }
  const foods = await prisma.food.findMany();
  const byName = new Map(foods.map((f) => [f.name, f]));
  console.log(`Seeded ${DEMO_FOODS.length} demo foods.`);

  // A target period effective from the start of the seeded window, so historical days score.
  const firstDate = format(addDays(new Date(), -(DAYS - 1)), "yyyy-MM-dd");
  const existingTarget = await prisma.targetPeriod.findFirst({ where: { effectiveFrom: firstDate } });
  if (!existingTarget) {
    await prisma.targetPeriod.create({
      data: {
        effectiveFrom: firstDate,
        kcal: 2400,
        proteinG: 180,
        carbsG: 240,
        fatG: 80,
        note: "Demo target: 82kg, 17% deficit (spec §7.3).",
      },
    });
    console.log("Seeded a demo macro target (2400/180/240/80).");
  }

  // A repeating day that roughly hits the target, so the diary and charts have real numbers.
  const template: { slot: string; food: string; grams: number }[] = [
    { slot: "breakfast", food: "Rolled oats", grams: 80 },
    { slot: "breakfast", food: "Skyr, plain", grams: 200 },
    { slot: "breakfast", food: "Banana", grams: 120 },
    { slot: "lunch", food: "Chicken breast", grams: 180 },
    { slot: "lunch", food: "White rice, cooked", grams: 250 },
    { slot: "lunch", food: "Broccoli", grams: 200 },
    { slot: "dinner", food: "Lean beef mince 5%", grams: 150 },
    { slot: "dinner", food: "Sweet potato", grams: 250 },
    { slot: "dinner", food: "Olive oil", grams: 10 },
    { slot: "postWorkout", food: "Whey protein", grams: 30 },
    { slot: "snack1", food: "Almonds", grams: 25 },
  ];

  let entryCount = 0;
  // Two weeks of diary is enough for the day view, planner diff and adherence to be meaningful.
  for (let i = 13; i >= 0; i--) {
    const date = format(addDays(new Date(), -i), "yyyy-MM-dd");
    if (await prisma.diaryEntry.findFirst({ where: { date } })) continue;

    for (const row of template) {
      const food = byName.get(row.food);
      if (!food) continue;
      // Real logging isn't identical every day — vary portions a little.
      const grams = Math.round(row.grams * (0.9 + Math.random() * 0.2));
      await prisma.diaryEntry.create({
        data: { date, slot: row.slot as never, foodId: food.id, grams },
      });
      entryCount++;
    }
  }
  console.log(`Seeded ${entryCount} diary entries over the last 14 days.`);
}

const HABITS = ["10k steps", "7h sleep", "3L water", "Protein target hit", "Weigh-in logged"];

/** §8 plan: Wednesday easy, Saturday easy, Sunday long — the windows that don't sit the day
 * before a lower session. */
const RUN_DAYS: { weekday: number; type: string; km: number }[] = [
  { weekday: 3, type: "easy", km: 5 },
  { weekday: 6, type: "easy", km: 5 },
  { weekday: 7, type: "long", km: 8 },
];

async function seedDemoRunsAndHabits() {
  for (const name of HABITS) {
    const existing = await prisma.habit.findFirst({ where: { name } });
    if (!existing) await prisma.habit.create({ data: { name } });
  }
  const habits = await prisma.habit.findMany();

  let runCount = 0;
  let habitLogCount = 0;

  for (let i = DAYS - 1; i >= 0; i--) {
    const day = addDays(new Date(), -i);
    const date = format(day, "yyyy-MM-dd");
    const jsDay = day.getDay();
    const weekday = jsDay === 0 ? 7 : jsDay;

    const plan = RUN_DAYS.find((r) => r.weekday === weekday);
    if (plan && !(await prisma.run.findFirst({ where: { date } }))) {
      const skipped = Math.random() < 0.15;
      // Slow build across the block, plus a little day-to-day variation.
      const weekIndex = Math.floor((DAYS - 1 - i) / 7);
      const km = plan.km * (1 + 0.03 * weekIndex) * (0.95 + Math.random() * 0.1);
      const paceSec = 330 + Math.random() * 40; // ~5:30-6:10/km easy
      const durationS = Math.round(km * paceSec);
      const avgHr = Math.round(138 + Math.random() * 14); // mostly Z2
      const rpe = 4 + Math.round(Math.random());

      await prisma.run.create({
        data: {
          date,
          type: plan.type as never,
          distanceM: skipped ? 0 : Math.round(km * 1000),
          durationS: skipped ? 0 : durationS,
          avgHr: skipped ? null : avgHr,
          rpe: skipped ? null : rpe,
          shoes: skipped ? null : "Daily trainers",
          wasSkipped: skipped,
          skipReason: skipped ? SKIP_REASONS[Math.floor(Math.random() * SKIP_REASONS.length)] : null,
          paceSecPerKm: skipped ? null : paceSec,
          estKcal: skipped ? null : 1.036 * 80 * km,
          trainingLoad: skipped ? null : rpe * (durationS / 60),
        },
      });
      runCount++;
    }

    // Habits only for the recent fortnight — enough for the review, not 84 days of noise.
    if (i < 14) {
      for (const habit of habits) {
        const exists = await prisma.habitLog.findFirst({ where: { habitId: habit.id, date } });
        if (exists) continue;
        await prisma.habitLog.create({ data: { habitId: habit.id, date, done: Math.random() < 0.7 } });
        habitLogCount++;
      }
    }
  }

  console.log(`Seeded ${runCount} runs and ${habitLogCount} habit logs.`);
}

async function clearDemoData() {
  await prisma.personalRecord.deleteMany();
  await prisma.setLog.deleteMany();
  await prisma.workoutSession.deleteMany();
  await prisma.weighIn.deleteMany();
  await prisma.shoppingListItem.deleteMany();
  await prisma.plannedMeal.deleteMany();
  await prisma.mealPlan.deleteMany();
  await prisma.diaryEntry.deleteMany();
  await prisma.targetPeriod.deleteMany();
  await prisma.habitLog.deleteMany();
  await prisma.run.deleteMany();
  await prisma.weeklyReview.deleteMany();
  console.log("Cleared weigh-ins, sessions, set logs, PRs, diary, meal plans, targets, runs and reviews.");
}

/**
 * The demo seeder wipes every user table before writing fabricated data. Now that
 * DATABASE_URL points at the hosted Postgres, running it by accident would destroy real
 * training history, so it refuses anything that isn't a local database unless forced.
 */
function assertNotProduction(): void {
  if (process.argv.includes("--force")) return;
  const host = (() => {
    try {
      return new URL(connectionString!).hostname;
    } catch {
      return "";
    }
  })();
  const isLocal = ["localhost", "127.0.0.1", "::1", "host.docker.internal"].includes(host);
  if (!isLocal) {
    throw new Error(
      `Refusing to seed demo data into "${host}" — this deletes all real weigh-ins, sessions, ` +
        "set logs, diary entries and runs. Point DATABASE_URL at a local database, or pass " +
        "--force if you genuinely mean to wipe that one."
    );
  }
}

async function main() {
  assertNotProduction();
  if (process.argv.includes("--clear")) {
    await clearDemoData();
    return;
  }
  await clearDemoData();
  await seedDemoWeighIns();
  await seedDemoSessions();
  await seedDemoFoodsAndDiary();
  await seedDemoRunsAndHabits();
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

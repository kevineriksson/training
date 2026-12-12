import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/** Everything, as plain CSV or JSON. Your data should never be trapped in this app. */
const TABLES = {
  weighIns: () => prisma.weighIn.findMany({ orderBy: { date: "asc" } }),
  measurements: () => prisma.measurement.findMany({ orderBy: { date: "asc" } }),
  sessions: () => prisma.workoutSession.findMany({ orderBy: { date: "asc" } }),
  setLogs: () =>
    prisma.setLog.findMany({
      orderBy: { id: "asc" },
      include: { exercise: { select: { name: true } }, session: { select: { date: true } } },
    }),
  personalRecords: () =>
    prisma.personalRecord.findMany({ orderBy: { date: "asc" }, include: { exercise: { select: { name: true } } } }),
  runs: () => prisma.run.findMany({ orderBy: { date: "asc" } }),
  foods: () => prisma.food.findMany({ orderBy: { name: "asc" } }),
  diary: () =>
    prisma.diaryEntry.findMany({ orderBy: { date: "asc" }, include: { food: { select: { name: true } } } }),
  targets: () => prisma.targetPeriod.findMany({ orderBy: { effectiveFrom: "asc" } }),
  weeklyReviews: () => prisma.weeklyReview.findMany({ orderBy: { weekStartDate: "asc" } }),
} as const;

type TableName = keyof typeof TABLES;

function flatten(row: Record<string, unknown>): Record<string, unknown> {
  const flat: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (value && typeof value === "object" && !(value instanceof Date)) {
      // One level of nesting is enough: exercise.name, session.date, food.name.
      for (const [innerKey, innerValue] of Object.entries(value as Record<string, unknown>)) {
        flat[`${key}_${innerKey}`] = innerValue;
      }
    } else {
      flat[key] = value instanceof Date ? value.toISOString() : value;
    }
  }
  return flat;
}

function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";
  const flatRows = rows.map(flatten);
  const columns = [...new Set(flatRows.flatMap((r) => Object.keys(r)))];

  const escape = (value: unknown) => {
    if (value === null || value === undefined) return "";
    const str = String(value);
    // Quote anything that could break a CSV parser, doubling embedded quotes.
    return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };

  return [columns.join(","), ...flatRows.map((row) => columns.map((c) => escape(row[c])).join(","))].join("\n");
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const table = params.get("table") as TableName | null;
  const wantsJson = params.get("format") === "json";

  if (table) {
    if (!(table in TABLES)) {
      return NextResponse.json({ error: `Unknown table. Try one of: ${Object.keys(TABLES).join(", ")}` }, { status: 400 });
    }
    const rows = (await TABLES[table]()) as unknown as Record<string, unknown>[];
    if (wantsJson) return NextResponse.json({ [table]: rows });
    return new NextResponse(toCsv(rows), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="minmax-${table}.csv"`,
      },
    });
  }

  // No table named: everything as one JSON document.
  const all: Record<string, unknown> = { exportedAt: new Date().toISOString() };
  for (const name of Object.keys(TABLES) as TableName[]) {
    all[name] = await TABLES[name]();
  }
  return new NextResponse(JSON.stringify(all, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="minmax-export.json"`,
    },
  });
}

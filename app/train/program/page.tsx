import Link from "next/link";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function ProgramPage() {
  const program = await prisma.program.findFirst({
    orderBy: { importedAt: "desc" },
    include: {
      weeks: {
        orderBy: { weekNumber: "asc" },
        include: {
          days: {
            orderBy: { dayIndex: "asc" },
            include: { prescriptions: { orderBy: { orderIndex: "asc" }, include: { exercise: true } } },
          },
        },
      },
    },
  });

  if (!program) {
    return (
      <div className="p-4 text-sm text-muted-foreground">
        No program imported yet.{" "}
        <Link href="/settings/import" className="underline underline-offset-2">
          Import your Min-Max spreadsheet
        </Link>
        .
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 p-4 pb-24">
      <div>
        <h1 className="text-xl font-semibold">{program.name}</h1>
        <p className="text-xs text-muted-foreground">
          {program.weeksTotal} weeks · imported {program.importedAt.toISOString().slice(0, 10)}
        </p>
      </div>

      {program.weeks.map((week) => (
        <section key={week.id} className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold">
            Week {week.weekNumber}
            <span className="ml-2 font-normal text-muted-foreground">
              Block {week.block}
              {week.isIntroWeek ? " · Intro" : ""}
              {week.isDeloadWeek ? " · Deload" : ""}
            </span>
          </h2>
          {week.days.map((day) => (
            <div key={day.id} className="rounded-md border border-border p-3">
              <p className="text-sm font-medium">{day.label}</p>
              {!day.isRestDay && (
                <ul className="mt-2 flex flex-col gap-1.5">
                  {day.prescriptions.map((p) => (
                    <li key={p.id} className="flex items-baseline justify-between text-sm">
                      <span>{p.exercise.name}</span>
                      <span className="font-mono tabular-nums text-muted-foreground">
                        {p.workingSets}×{p.repLow ?? "–"}
                        {p.repHigh && p.repHigh !== p.repLow ? `-${p.repHigh}` : ""} @{p.rirSet1}
                        {p.rirSet2 !== null ? `/${p.rirSet2}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

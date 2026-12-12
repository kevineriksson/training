import Link from "next/link";

const LINKS = [
  { href: "/train/session", label: "Log today's session", hint: "Set logger, rest timer, PRs" },
  { href: "/train/history", label: "History", hint: "e1RM charts, PR feed, past sessions" },
  { href: "/train/volume", label: "Volume", hint: "Weekly hard sets per muscle vs the band" },
  { href: "/train/runs", label: "Runs", hint: "Easy-day log, pace, ACWR guardrail" },
  { href: "/train/program", label: "Program", hint: "The imported 12 weeks, read-only" },
  { href: "/settings", label: "Settings", hint: "Import, exercise images" },
];

export default function TrainPage() {
  return (
    <div className="flex flex-col gap-3 p-4 pb-24">
      <h1 className="text-xl font-semibold">Train</h1>
      {LINKS.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          className="flex min-h-12 flex-col justify-center rounded-md border border-border p-3"
          style={{ touchAction: "manipulation" }}
        >
          <span className="text-sm font-medium">{link.label}</span>
          <span className="text-xs text-muted-foreground">{link.hint}</span>
        </Link>
      ))}
    </div>
  );
}

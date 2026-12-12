import Link from "next/link";

const LINKS = [
  { href: "/settings/import", label: "Import program", hint: "Parse your Min-Max spreadsheet" },
  { href: "/settings/exercise-images", label: "Exercise images", hint: "Auto-match and hand-map demo photos" },
];

export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-3 p-4 pb-24">
      <h1 className="text-xl font-semibold">Settings</h1>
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

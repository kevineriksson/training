"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dumbbell, LineChart, ListChecks, UtensilsCrossed, Home } from "lucide-react";

const TABS = [
  { href: "/", label: "Today", icon: Home },
  { href: "/food", label: "Food", icon: UtensilsCrossed },
  { href: "/train", label: "Train", icon: Dumbbell },
  { href: "/body", label: "Body", icon: LineChart },
  { href: "/review", label: "Review", icon: ListChecks },
];

export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-background/95 backdrop-blur"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="mx-auto flex max-w-md">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                className="flex min-h-12 flex-col items-center justify-center gap-0.5 py-2 text-xs"
                style={{ touchAction: "manipulation" }}
              >
                <Icon
                  className="h-6 w-6"
                  strokeWidth={active ? 2.5 : 1.75}
                  style={{ color: active ? "var(--on-target)" : "var(--muted-foreground)" }}
                />
                <span style={{ color: active ? "var(--foreground)" : "var(--muted-foreground)" }}>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

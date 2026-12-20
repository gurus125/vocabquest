"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { clsx } from "clsx";
import { Icon, type IconName } from "@/components/ui/icons";
import { Logo } from "./logo";

export const NAV: { href: string; label: string; icon: IconName }[] = [
  { href: "/home", label: "Home", icon: "home" },
  { href: "/vocabulary", label: "Vocabulary", icon: "book" },
  { href: "/practice", label: "Practice", icon: "play" },
  { href: "/games", label: "Games", icon: "gamepad" },
  { href: "/progress", label: "Progress", icon: "chart" },
];

/** Sections that live under a nav item without sharing its path. */
const ALSO: Record<string, string[]> = { "/games": ["/arena"] };

function useActive() {
  const path = usePathname();
  return (href: string) => [href, ...(ALSO[href] ?? [])].some((h) => path === h || path.startsWith(`${h}/`));
}

/** Desktop sidebar. */
export function Sidebar() {
  const isActive = useActive();
  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-border bg-surface px-3 py-5 lg:flex">
      <Link href="/home" className="mb-6 px-3" aria-label="VocabQuest home">
        <Logo />
      </Link>
      <nav aria-label="Main">
        <ul className="space-y-1">
          {NAV.map((n) => (
            <li key={n.href}>
              <Link
                href={n.href}
                aria-current={isActive(n.href) ? "page" : undefined}
                className={clsx(
                  "flex min-h-11 items-center gap-3 rounded-xl px-3 font-medium",
                  isActive(n.href) ? "bg-primary-soft text-primary" : "text-muted hover:bg-surface-2 hover:text-text",
                )}
              >
                <Icon name={n.icon} />
                {n.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </aside>
  );
}

/** Mobile bottom navigation. */
export function BottomNav() {
  const isActive = useActive();
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {NAV.map((n) => (
          <li key={n.href}>
            <Link
              href={n.href}
              aria-current={isActive(n.href) ? "page" : undefined}
              className={clsx("flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium", isActive(n.href) ? "text-primary" : "text-muted")}
            >
              <Icon name={n.icon} />
              {n.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

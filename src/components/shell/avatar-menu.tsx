"use client";

import { clearUserCache } from "@/components/shell/sw-register";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icons";
import { signOut } from "@/app/actions/auth";

export function AvatarMenu({ name, email, isAdmin }: { name: string; email: string; isAdmin: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onClick = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);
  const initial = (name || email || "?").trim()[0]?.toUpperCase() ?? "?";
  const item = "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm hover:bg-surface-2";
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        onClick={() => setOpen((o) => !o)}
        className="grid size-11 place-items-center rounded-full bg-primary-soft font-bold text-primary"
      >
        {initial}
      </button>
      {open ? (
        <div role="menu" className="animate-pop absolute right-0 z-50 mt-2 w-60 rounded-xl border border-border bg-surface p-2 shadow-card">
          <div className="px-3 py-2 text-sm">
            <p className="font-semibold">{name || "Learner"}</p>
            <p className="truncate text-muted">{email}</p>
          </div>
          <hr className="my-1 border-border" />
          <Link role="menuitem" href="/settings" className={item} onClick={() => setOpen(false)}>
            <Icon name="settings" /> Settings
          </Link>
          <Link role="menuitem" href="/offline-review" className={item} onClick={() => setOpen(false)}>
            <Icon name="wifiOff" /> Offline review
          </Link>
          {isAdmin ? (
            <Link role="menuitem" href="/admin" className={item} onClick={() => setOpen(false)}>
              <Icon name="shield" /> Admin
            </Link>
          ) : null}
          <Link role="menuitem" href="/privacy" className={item} onClick={() => setOpen(false)}>
            <Icon name="user" /> Privacy
          </Link>
          <form action={signOut} onSubmit={() => clearUserCache()}>
            <button role="menuitem" type="submit" className={item}>
              <Icon name="logout" /> Log out
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}

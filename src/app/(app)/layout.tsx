import Link from "next/link";
import { after } from "next/server";
import { requireProfile, isAdminEmail, userClock } from "@/lib/auth";
import { Sidebar, BottomNav } from "@/components/shell/nav";
import { AvatarMenu } from "@/components/shell/avatar-menu";
import { OfflineBanner } from "@/components/shell/offline-banner";
import { ServiceWorkerRegister } from "@/components/shell/sw-register";
import { Logo } from "@/components/shell/logo";
import { Icon } from "@/components/ui/icons";
import { getStreak } from "@/server/streaks";
import { xpSummary } from "@/server/stats";
import { displayStreak } from "@/lib/gamification/streaks";
import { aiStatus } from "@/lib/ai/provider";
import { claimWordsDeferredForAi, startEnrichment } from "@/server/enrichment";
import { reportError } from "@/lib/errors";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, profile } = await requireProfile();
  if (aiStatus().configured) {
    // Resume words saved while AI was off; no scheduler does this locally.
    const ownerId = user.id;
    after(async () => {
      try {
        const ids = await claimWordsDeferredForAi(ownerId);
        if (ids.length) await startEnrichment(ownerId, ids);
      } catch (err) {
        await reportError(err, { area: "resume_deferred" });
      }
    });
  }
  const clock = await userClock(profile);
  const [streak, xp] = await Promise.all([getStreak(user.id), xpSummary(user.id, clock.today)]);
  const current = displayStreak(streak, clock.today);
  return (
    <div className="lg:flex">
      <Sidebar />
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
          <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4">
            <Link href="/home" className="lg:hidden" aria-label="VocabQuest home">
              <Logo compact />
            </Link>
            <div className="hidden lg:block" />
            <div className="flex items-center gap-2 sm:gap-3">
              <Link href="/progress" className="flex min-h-11 items-center gap-1.5 rounded-full bg-warning-soft px-3 text-sm font-semibold text-warning" aria-label={`Streak: ${current} day${current === 1 ? "" : "s"}`}>
                <Icon name="flame" className="size-4" /> {current}
              </Link>
              <Link href="/progress" className="flex min-h-11 items-center gap-1.5 rounded-full bg-primary-soft px-3 text-sm font-semibold text-primary" aria-label={`Level ${xp.level}, ${xp.total} XP`}>
                <Icon name="bolt" className="size-4" /> Lv {xp.level}
              </Link>
              <AvatarMenu name={profile.display_name} email={user.email ?? ""} isAdmin={isAdminEmail(user.email)} />
            </div>
          </div>
        </header>
        <OfflineBanner />
        <main id="main" className="mx-auto max-w-5xl px-4 pb-28 pt-5 lg:pb-12">
          {children}
        </main>
      </div>
      <BottomNav />
      <ServiceWorkerRegister />
    </div>
  );
}

import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { recordActiveDay, reconcileStreak, type StreakEvents, type StreakNotice, type StreakState } from "@/lib/gamification/streaks";
import { getConfig } from "@/lib/config";
import { track } from "@/lib/analytics";

type StreakRow = {
  owner_id: string;
  current: number;
  longest: number;
  last_active_date: string | null;
  last_covered_date: string | null;
  freezes_available: number;
  pending_notice: string | null;
  version: number;
};

function toState(r: StreakRow): StreakState {
  return {
    current: r.current,
    longest: r.longest,
    lastActiveDate: r.last_active_date,
    lastCoveredDate: r.last_covered_date,
    freezesAvailable: r.freezes_available,
    notice: r.pending_notice ? (JSON.parse(r.pending_notice) as StreakNotice) : null,
  };
}

async function load(ownerId: string): Promise<StreakRow> {
  const db = adminClient();
  const { data } = await db.from("streaks").select("*").eq("owner_id", ownerId).maybeSingle();
  if (data) return data;
  await db.from("streaks").upsert({ owner_id: ownerId }, { onConflict: "owner_id" });
  return (await db.from("streaks").select("*").eq("owner_id", ownerId).single()).data!;
}

/** Optimistic-concurrency update; retries on conflict. */
async function mutate(ownerId: string, fn: (s: StreakState) => { state: StreakState; events: StreakEvents }) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await load(ownerId);
    const { state, events } = fn(toState(row));
    const { data } = await adminClient()
      .from("streaks")
      .update({
        current: state.current,
        longest: state.longest,
        last_active_date: state.lastActiveDate,
        last_covered_date: state.lastCoveredDate,
        freezes_available: state.freezesAvailable,
        pending_notice: state.notice ? JSON.stringify(state.notice) : null,
        version: row.version + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("owner_id", ownerId)
      .eq("version", row.version)
      .select("owner_id");
    if (data && data.length) {
      if (events.freezesUsed) await track(ownerId, "freeze_used", { streak_length: state.current, days: events.freezesUsed });
      if (events.broken) await track(ownerId, "streak_broken", { streak_length: toState(row).current });
      if (events.extended) await track(ownerId, "streak_extended", { streak_length: state.current });
      return { state, events };
    }
  }
  throw new Error("Could not update streak (concurrent updates).");
}

export async function recordActivity(ownerId: string, today: string) {
  const cfg = await getConfig();
  return mutate(ownerId, (s) =>
    recordActiveDay(s, today, { freezeEveryDays: cfg.streaks.freeze_every_days, maxFreezes: cfg.streaks.max_freezes }),
  );
}

/** Called when the user opens the app: applies freezes / breaks and returns any notice. */
export async function reconcileOnOpen(ownerId: string, today: string) {
  const row = await load(ownerId);
  const current = toState(row);
  const r = reconcileStreak(current, today);
  if (r.events.freezesUsed || r.events.broken) {
    const saved = await mutate(ownerId, (s) => reconcileStreak(s, today));
    return saved.state;
  }
  return current;
}

export async function clearStreakNotice(ownerId: string) {
  await adminClient().from("streaks").update({ pending_notice: null }).eq("owner_id", ownerId);
}

export async function getStreak(ownerId: string) {
  return toState(await load(ownerId));
}

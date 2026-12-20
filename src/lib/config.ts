import "server-only";
import { cache } from "react";
import { adminClient } from "@/lib/supabase/admin";
import { DEFAULT_XP, type XpConfig } from "@/lib/gamification/xp";
import { DEFAULT_OPPONENTS, type OpponentConfig } from "@/lib/battle/simulator";
import { DEFAULT_GAMES, type GamesConfig } from "@/lib/games/config";

export interface QuotaConfig {
  enrich_words_per_day: number;
  batch_size: number;
  inline_max: number;
  global_concurrency: number;
  import_max_rows: number;
  import_max_bytes: number;
  daily_ai_budget_usd: number;
}
export interface StreakCfg {
  freeze_every_days: number;
  max_freezes: number;
  min_questions_for_active_day: number;
}
export interface SessionCfg {
  mix: { due: number; weak: number; new: number };
  max_questions: number;
  resume_hours: number;
  min_ready_words: number;
  min_matching_words: number;
}
export interface FeatureCfg {
  listen_and_spell: boolean;
  which_sense: boolean;
  collocation: boolean;
  share_target: boolean;
  weekly_email: boolean;
}

export interface AppConfig {
  xp: XpConfig;
  opponents: OpponentConfig;
  quotas: QuotaConfig;
  streaks: StreakCfg;
  session: SessionCfg;
  features: FeatureCfg;
  games: GamesConfig;
}

export const DEFAULT_CONFIG: AppConfig = {
  xp: DEFAULT_XP,
  opponents: DEFAULT_OPPONENTS,
  quotas: {
    enrich_words_per_day: 300,
    batch_size: 20,
    inline_max: 5,
    global_concurrency: 4,
    import_max_rows: 2000,
    import_max_bytes: 5 * 1024 * 1024,
    daily_ai_budget_usd: 5,
  },
  streaks: { freeze_every_days: 7, max_freezes: 2, min_questions_for_active_day: 5 },
  session: { mix: { due: 0.6, weak: 0.25, new: 0.15 }, max_questions: 50, resume_hours: 24, min_ready_words: 3, min_matching_words: 4 },
  features: { listen_and_spell: true, which_sense: true, collocation: true, share_target: true, weekly_email: true },
  games: DEFAULT_GAMES,
};

const CONFIG_TTL_MS = 60_000;
let cached: { at: number; value: AppConfig } | null = null;

/**
 * Tunable values from scoring_config, merged over safe defaults. Kept in
 * memory for a minute: they change rarely, and this saves a database round
 * trip on every request. Changes in scoring_config apply within a minute.
 */
export const getConfig = cache(async (): Promise<AppConfig> => {
  if (cached && Date.now() - cached.at < CONFIG_TTL_MS) return cached.value;
  const value = await loadConfig();
  cached = { at: Date.now(), value };
  return value;
});

async function loadConfig(): Promise<AppConfig> {
  const { data } = await adminClient().from("scoring_config").select("key, value");
  const out = structuredClone(DEFAULT_CONFIG) as unknown as Record<string, Record<string, unknown>>;
  for (const row of data ?? []) {
    if (row.key in out && row.value && typeof row.value === "object") {
      out[row.key] = { ...out[row.key], ...(row.value as Record<string, unknown>) };
    }
  }
  return out as unknown as AppConfig;
}

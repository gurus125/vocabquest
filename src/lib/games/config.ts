/** Tunable game values (scoring_config key "games"). Shared by server and tests. */
export interface BombConfig {
  bombs_per_level: number;
  /** Mistakes a player can survive; the next one sets the bomb off. */
  shields: number;
  base_seconds: number;
  /** Seconds removed per level after the first. */
  seconds_step: number;
  min_seconds: number;
  level_clear_xp: number;
  max_level: number;
}

export interface RainConfig {
  words_per_wave: number;
  drops_per_wave: number;
  waves: number;
  /** Misses the floor can take; it breaks on the last one. */
  floor: number;
  first_fall_ms: number;
  fall_factor: number;
  min_fall_ms: number;
  first_gap_ms: number;
  gap_factor: number;
  min_gap_ms: number;
  hit_points: number;
  max_combo_multiplier: number;
  wrong_tap_lockout_ms: number;
  /** Network allowance when judging whether a drop was still falling. */
  grace_ms: number;
  max_xp: number;
}

export interface GamesConfig {
  bomb: BombConfig;
  rain: RainConfig;
}

export const DEFAULT_GAMES: GamesConfig = {
  bomb: { bombs_per_level: 10, shields: 2, base_seconds: 20, seconds_step: 2, min_seconds: 8, level_clear_xp: 20, max_level: 10 },
  rain: {
    words_per_wave: 4,
    drops_per_wave: 6,
    waves: 8,
    floor: 3,
    first_fall_ms: 9000,
    fall_factor: 0.88,
    min_fall_ms: 3500,
    first_gap_ms: 2200,
    gap_factor: 0.9,
    min_gap_ms: 700,
    hit_points: 10,
    max_combo_multiplier: 4,
    wrong_tap_lockout_ms: 600,
    grace_ms: 600,
    max_xp: 25,
  },
};

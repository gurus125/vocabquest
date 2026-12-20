-- Games: Defuse the Bomb and Word Rain run on the quiz engine as sessions
-- with mode 'game'. Every answer is still graded and timed on the server.

alter table public.quiz_sessions drop constraint quiz_sessions_mode_check;
alter table public.quiz_sessions add constraint quiz_sessions_mode_check
  check (mode in ('normal', 'review', 'challenge', 'battle', 'drill', 'game'));
alter table public.quiz_sessions add column game text check (game in ('bomb', 'rain'));
-- Per-game details the server tracks (level, shields, waves, combo, lockout).
alter table public.quiz_sessions add column game_state jsonb not null default '{}';
alter table public.quiz_sessions add constraint quiz_sessions_game_matches_mode check ((mode = 'game') = (game is not null));
create index quiz_sessions_owner_game_idx on public.quiz_sessions (owner_id, game, started_at desc) where game is not null;

-- Question rows record the word each question is about, which for many
-- question types (and every Word Rain drop) is the answer. The app reads them
-- only with the service role, so browsers get no direct access at all.
drop policy "quiz_questions: select own" on public.quiz_questions;
revoke all on public.quiz_questions from anon, authenticated;

insert into public.scoring_config (key, value) values
  ('games', '{
     "bomb": {
       "bombs_per_level": 10,
       "shields": 2,
       "base_seconds": 20,
       "seconds_step": 2,
       "min_seconds": 8,
       "level_clear_xp": 20,
       "max_level": 10
     },
     "rain": {
       "words_per_wave": 4,
       "drops_per_wave": 6,
       "waves": 8,
       "floor": 3,
       "first_fall_ms": 9000,
       "fall_factor": 0.88,
       "min_fall_ms": 3500,
       "first_gap_ms": 2200,
       "gap_factor": 0.9,
       "min_gap_ms": 700,
       "hit_points": 10,
       "max_combo_multiplier": 4,
       "wrong_tap_lockout_ms": 600,
       "grace_ms": 600,
       "max_xp": 25
     }
   }'::jsonb)
on conflict (key) do nothing;

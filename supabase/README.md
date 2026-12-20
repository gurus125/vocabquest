# Supabase

This folder holds VocabQuest's database: local stack config (`config.jsonc`), migrations and seed data.

## Commands

| Command | What it does |
| --- | --- |
| `npm run db:start` | Start the local stack (Postgres, Auth, REST, Mailpit). Unused services are skipped |
| `npm run db:reset` | Drop the local database and re-apply every migration plus `seed.sql` |
| `npm run db:types` | Regenerate `src/lib/supabase/database.types.ts` |
| `npx supabase status` | Show URLs and keys for `.env.local` |
| `npx supabase db push` | Apply migrations to a linked hosted project |

## Migrations

| File | Contents |
| --- | --- |
| `20261219000001_core_schema.sql` | All tables, indexes, RLS policies, the profile-on-signup trigger, and trusted SQL functions |
| `20261219000002_reference_data.sql` | `scoring_config` rows (XP, streaks, opponents, quotas, session mix, feature flags) and the achievement catalogue |
| `20261219000003_practice_additions.sql` | Serve times, re-asks, stored session outcome, one daily challenge per day, `xp_totals` |
| `20261219000004_ownership_guards.sql` | Triggers that reject a child row whose parent belongs to another user |
| `20261220000005_function_search_path.sql` | Pins the `search_path` of the `updated_at` trigger helper (Supabase security advisor) |
| `20261221000006_games.sql` | `game` session mode (Defuse the Bomb, Word Rain), per-game state, the `games` settings, and no browser access to `quiz_questions` |

Add new changes as new migration files. Never edit an applied one.

## Security model

RLS is enabled on every table.

| Group | Tables | What a signed-in user can do |
| --- | --- | --- |
| Owner content | `vocabulary_lists`, `words`, `word_senses`, `word_synonyms`, `word_antonyms`, `word_examples`, `word_extras` | Full CRUD on their own rows |
| Reports and devices | `question_reports` | Insert and read their own rows (new reports must be `open`) |
| | `push_subscriptions` | Read and delete their own rows |
| Server-authoritative | `profiles`, `word_progress`, `review_logs`, `fsrs_params`, `enrichment_jobs`, `quiz_sessions`, `user_answers`, `daily_activity`, `streaks`, `xp_transactions`, `user_achievements`, `ai_battles`, `weekly_reports` | Read their own rows. Only server code writes, through the service role |
| Shared reference | `lexicon_entries`, `scoring_config`, `achievements` | Read |
| Closed | `quiz_answer_keys`, `quiz_questions`, `ai_battle_timelines`, `ai_usage`, `analytics_events`, `rate_limits`, `cron_runs` | Nothing. No policies, and privileges are revoked |

The shared lexicon cache is readable by every user. It never holds a user's own context sentence.

Questions are closed because each row records the word it is about, which for many question types (and every Word Rain drop) is the answer.

Other protections:

- **Trusted functions** (`finalize_session`, `rate_limit_hit`, `bump_daily_counter`, `xp_totals`, `claim_enrichment_jobs`, `requeue_stale_enrichment_jobs`) are `security definer` and executable only by `service_role`.
- **Ownership guards** stop rows being linked across users even by service-role code (error `42501`). For example, a word can't be added to another user's list, and an answer can't be attached to another user's question.

`tests/db/rls.test.ts` checks these rules against the local stack.

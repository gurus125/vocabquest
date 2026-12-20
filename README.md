# VocabQuest

VocabQuest turns the words a learner collects into words they can use. It builds quizzes from the learner's own word list, schedules each word for review just before it would be forgotten (FSRS), and keeps people coming back with streaks, a daily goal and friendly battles against a simulated opponent.

This repository is the full implementation of *VocabQuest Product & Development Plan v2.0*, phases 0–5.

| Phase | What's in it |
| --- | --- |
| 0 – Foundation | Next.js App Router + TypeScript, Supabase auth (email/password, reset), Postgres schema with row-level security on every table, design tokens (light/dark/system), app shell, error and loading states, Sentry/PostHog hooks |
| 1 – Vocabulary core | Collections, quick add with context sentence, bulk paste, CSV/XLSX import with column mapping and duplicate handling, starter packs, AI word profiles (batched, cached, validated by code), editable senses/examples/extras, needs-review queue, problem reports |
| 2 – Practice + FSRS | Server-authoritative quiz engine: 10 question types, one question revealed at a time, server-measured response time, idempotent answers, re-asks for missed words, FSRS scheduling from the first quiz, results with review and "drill missed words" |
| 3 – Gamification + beta hardening | XP ledger with per-word daily cap, levels, streaks with freezes (section 9.1), daily goal, daily challenge, achievements, Home and Progress screens, PWA install + push reminders, offline review queue, analytics events, privacy page, data export, account deletion, accessibility pass |
| 4 – AI competition | Arena with Beginner / Intermediate / Expert / Rival opponents, seeded opponent timelines pre-computed on the server and revealed only as time passes, live battle screen, results, Elo-style rating, history. No AI calls during battles |
| 5 – Smart learning | Adaptive 60/25/15 session mix, weak-word detection, 7-day review forecast, weekly reports (in app + optional email), "Which sense?", collocation and listen-and-spell questions, share-to-app capture, personal FSRS tuning from review logs |
| Games (added after the plan) | A Games section (with the Arena) holding **Defuse the Bomb**: timed levels of 10 bombs where you cut the word wire for a synonym, antonym, meaning or odd one out, with 2 shields and unlockable levels. It also holds **Word Rain**: meanings fall in faster and faster waves and you tap the matching word before they land, with combos and a floor that breaks after 3 misses |

## Architecture

- **Next.js 16 (App Router)** with Server Components and Server Actions. Request-time auth runs in `src/proxy.ts`.
- **Supabase**: Postgres, Auth and RLS. Migrations live in `supabase/migrations`.
- **Two database clients**:
  - The user-scoped client (`src/lib/supabase/server.ts`) is used for reads and simple owner CRUD, protected by RLS.
  - The service-role client (`src/lib/supabase/admin.ts`) is used only in trusted server code (grading, XP, battles, enrichment), and every query filters by `owner_id`.
  - Ownership-guard triggers (`20261219000004_ownership_guards.sql`) stop either path from linking rows across users.
- **Server-authoritative play.** Each rule below is backed by the named table, column or check:

  | Rule | How it's enforced |
  | --- | --- |
  | Answer keys never reach the browser | Stored in `quiz_answer_keys`, which has no RLS policy and no privileges for browser roles |
  | Answers are recorded once | `user_answers` is unique per question and per idempotency key |
  | XP can't be double-counted | XP is an immutable ledger (`xp_transactions`) with unique references |
  | Response times can't be spoofed | Measured on the server from `quiz_questions.served_at` |
  | Battle opponents can't be predicted | The opponent's timeline is stored in `ai_battle_timelines` before the user answers, and only revealed events reach the client |
  | Games can't be won from the browser | Each bomb is an ordinary server-graded, server-timed question; the server stops serving bombs once the shields are gone. A Word Rain tap names a word button, and the server matches it by its own clock against drops still falling, using answer keys the browser never receives |
  | Questions don't reveal their answers | `quiz_questions` records the word each question is about, so browsers have no access to it at all; the app reads it with the service role |
- **AI** (`src/lib/ai`):
  - Two interchangeable providers with structured output validated by Zod: Claude through the Anthropic SDK (`anthropic.ts`, default Claude Haiku) and OpenAI through the Responses API (`openai.ts`, default `gpt-6-luna` with reasoning off and `store: false`).
  - Up to 20 words per call, with a 15 s timeout and retry/backoff.
  - A shared lexicon cache avoids generating a word twice; the user's own sentence is never stored in it.
  - Per-user daily quotas, plus spend tracking and a budget alert in `ai_usage`.
  - Only the word, its language, an optional context sentence and the translation language are sent to the provider. No names or emails.
- **Spaced repetition**: `ts-fsrs` (`src/lib/srs`). Ratings come from correctness, question type and the learner's own response-time percentiles. Personal initial stabilities are fitted weekly from review logs (`src/lib/srs/pretrain.ts`).
- **PWA**:
  - `src/app/manifest.ts` defines the manifest, including a share target to `/vocabulary/add`.
  - `public/sw.js` handles static caching, the offline fallback, push and notification clicks.
  - `/offline-review` downloads a review pack. Answers are queued in `localStorage` and re-graded by the server on sync, with no speed bonus.

```
src/
  app/                 routes (marketing, auth, app group, API routes, server actions)
  components/          UI by area (ui, shell, vocab, quiz, arena, settings, offline…)
  lib/                 pure logic (practice engine, srs, gamification, battle sim, text, import, ai)
  server/              trusted server services (practice, battles, enrichment, stats, notify, offline)
supabase/migrations/   schema, RLS, functions, reference data
tests/unit             pure logic (Vitest)
tests/db               RLS + engine integration against local Supabase (Vitest)
tests/e2e              Playwright, phone and desktop viewports, axe accessibility checks
```

## Local setup

Prerequisites: Node 22+, Docker (for the local Supabase stack).

1. Install dependencies:

   ```bash
   npm install
   ```

2. Start the local Supabase stack (Postgres, Auth, REST, Mailpit):

   ```bash
   npm run db:start
   ```

3. Write the local database's address and keys into `.env.local`. The command creates the file from `.env.example` if it doesn't exist, and keeps any other settings already in it:

   ```bash
   npm run env:local
   ```

   Run it again whenever the local database's keys change. Copying keys by hand is error-prone: a key missing even a few characters fails with "No suitable key or wrong key type".

4. Apply the migrations and reference data:

   ```bash
   npm run db:reset
   ```

5. Start the app:

   ```bash
   npm run dev
   ```

   Open http://localhost:3000. Local sign-up needs no email confirmation. Password-reset emails arrive in Mailpit at http://127.0.0.1:54324.

### Choosing an AI provider

Set one key in `.env.local`, then restart the app:

- `ANTHROPIC_API_KEY` uses Claude (Claude Haiku for word profiles).
- `OPENAI_API_KEY` uses OpenAI (`gpt-6-luna`, the lowest-cost OpenAI model, unless `OPENAI_MODEL` says otherwise).

If both are set, Claude is used unless `AI_PROVIDER=openai`. The admin page shows which provider and model are active, and the privacy page names the company that receives words.

If `/api/health` reports `"ai":false` after you add a key, run `npm run check:ai`. It reads the settings the way the app does and lists what to fix, without printing the key. Words saved while AI was off start automatically the next time you open the app with AI configured.

### Running without AI

If no AI key is set, nothing pretends to be AI:

- New words are saved and marked as waiting.
- Starter packs (curated content) and words with your own meaning work fully.
- The admin page shows "AI not configured".
- Waiting words are enriched automatically by the enrichment cron once a key is added.

`AI_PROVIDER=mock` is a recorded-fixture test double for end-to-end tests only. The app refuses it in production unless `ALLOW_MOCK_AI=1`.

## Environment variables

See `.env.example` for the full list.

| Variable | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | Supabase project |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Server-only service role for trusted writes |
| `NEXT_PUBLIC_SITE_URL` | yes | Auth redirects, email links |
| `CRON_SECRET` | yes in production | Bearer token for `/api/cron/*` (Vercel sends it automatically) |
| `ANTHROPIC_API_KEY` | for AI (one of two) | Word profiles with Claude |
| `AI_ENRICH_MODEL`, `AI_STRONG_MODEL` | no | Override the Claude enrichment and regeneration models |
| `OPENAI_API_KEY` | for AI (one of two) | Word profiles with OpenAI |
| `OPENAI_MODEL`, `OPENAI_STRONG_MODEL` | no | Override the OpenAI models (default `gpt-6-luna` for both) |
| `AI_PROVIDER` | no | `anthropic` or `openai`, when both keys are set |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | for push | Daily reminders. Generate keys with `npx web-push generate-vapid-keys` |
| `RESEND_API_KEY`, `EMAIL_FROM` | for email | Weekly report emails |
| `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN` | no | Error reporting |
| `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST` | no | Product analytics (events are always stored in `analytics_events` too) |
| `ADMIN_EMAILS` | no | Comma-separated emails that can open `/admin` |

## Database

Migrations, in order:

1. `20261219000001_core_schema.sql`: tables, indexes, RLS policies, trusted functions (`claim_enrichment_jobs`, `finalize_session`, `rate_limit_hit`, …).
2. `20261219000002_reference_data.sql`: `scoring_config` (XP, opponents, quotas, streaks, feature flags) and achievements.
3. `20261219000003_practice_additions.sql`: serve times, re-asks, the stored session outcome, one daily challenge per day, `xp_totals`.
4. `20261219000004_ownership_guards.sql`: parent-ownership triggers.
5. `20261220000005_function_search_path.sql`: pins the trigger helper's `search_path`.
6. `20261221000006_games.sql`: the `game` session mode and game settings, and closes browser access to `quiz_questions`.

Tuning values (XP amounts, opponent accuracy and speed, quotas, the session mix, game timings and rewards) live in the `scoring_config` table, not in code.

After a schema change, regenerate the types:

```bash
npm run db:types
```

## Scheduled jobs

| Route | Schedule (`vercel.json`) | What it does |
| --- | --- | --- |
| `/api/cron/enrichment` | daily, 03:00–04:00 UTC | Safety net for the enrichment queue and words deferred for quota. Words are normally profiled right after they're added, and words saved while AI was off start the next time their owner opens the app |
| `/api/cron/daily` | daily, 14:00–15:00 UTC | Sends reminders to users whose local reminder time has passed (outside quiet hours, only if the goal isn't met). On each user's Monday it also builds weekly reports, tunes FSRS and sends optional email. Also expires stale sessions and cleans up |

Both require `Authorization: Bearer $CRON_SECRET`, which Vercel sends automatically, and record runs in `cron_runs`, visible on `/admin`.

The schedules are daily because Vercel's Hobby plan allows cron jobs at most once a day and rejects deployments with more frequent schedules. With one daily run, reminders go out at about 14:00–15:00 UTC (7:30–8:30 pm in India), and only to users whose reminder time has passed by then. On a paid Vercel plan, set `/api/cron/daily` to hourly (`7 * * * *`) so reminders follow each user's own time, and `/api/cron/enrichment` to every 5 minutes. On other hosts, call the same URLs from any scheduler.

## Testing

```bash
npm run lint
npm run typecheck
npm run test:unit
npm run test:db
npm run build && npm run test:e2e
```

- `npm run test:unit`: pure logic (grader, generator, FSRS, streaks, XP, battle simulator, import, AI validation, smart selection).
- `npm run test:db`: needs `npm run db:start`. Covers RLS isolation, closed server-only tables, idempotent answers and XP, re-asks, the revision queue, battles and offline sync.
- `npm run test:e2e`: Playwright against `next start`, using the mock AI.
  - Covers sign-up, onboarding, the first quiz, a battle, offline sync, settings and export, with axe checks on key screens.
  - If Playwright can't find its browser, set `PW_CHROMIUM_PATH` to a local Chromium.

CI (`.github/workflows/ci.yml`) runs lint, typecheck, unit tests and build, then the database and end-to-end suites against a local Supabase stack.

## Deployment

1. Create a Supabase project, then link it and apply the migrations:

   ```bash
   npx supabase link --project-ref <ref>
   ```

   ```bash
   npx supabase db push
   ```

2. In Supabase Auth settings:
   - Set the Site URL to your domain.
   - Add `https://<domain>/auth/callback` to the redirect URLs.
   - Configure SMTP for password-reset emails.
3. Deploy to Vercel with the environment variables above. `vercel.json` registers the cron jobs, which run daily so the Hobby plan accepts them (see "Scheduled jobs").
   - Use Supabase's publishable key (`sb_publishable_…`) for `NEXT_PUBLIC_SUPABASE_ANON_KEY` and a secret key (`sb_secret_…`) for `SUPABASE_SERVICE_ROLE_KEY`. Supabase retires the legacy `anon` and `service_role` keys at the end of 2026. The full browser test suite passes with the new key types.
   - Set `NEXT_PUBLIC_SITE_URL` to the deployed address and redeploy, since it is built into the browser code.
   - Open `/api/health`. It should show `"ok":true` and `"database":"ok"`. `"key_rejected"` means `SUPABASE_SERVICE_ROLE_KEY` isn't this project's secret key (a common slip is pasting the local database's demo key); `"key_missing"` means it isn't set. Change it in Vercel, then redeploy.
4. Optional:
   - Add VAPID keys for push reminders.
   - Add a Resend key for weekly emails.
   - Add Sentry and PostHog keys.
   - Set `ADMIN_EMAILS`.

## Known limitations and next steps

- **Listen-and-spell** must speak the word, so the spoken text reaches the browser for that question type. It is the only type where this happens. It can be turned off with `features.listen_and_spell` in `scoring_config`.
- **FSRS tuning** fits the four initial stabilities from first/second review pairs. It does not run the full gradient-descent optimiser.
- **Live AI:** the OpenAI provider (`gpt-6-luna`) has been confirmed working with a real key. The Claude provider has not yet been run against the live API. Both are also covered by schema validation, the fixture-based mock provider, and tests that answer the Claude and OpenAI SDKs locally.
- **Push, email, Sentry and PostHog** are wired up but inactive until their keys are configured.
- **Offline review** serves a fresh pack of up to 20 questions. Feedback arrives after syncing, because answer keys never leave the server.
- **Deferred by the plan** (section 23): photo capture, "use it in a sentence", multiplayer, social features, subscriptions, native apps.

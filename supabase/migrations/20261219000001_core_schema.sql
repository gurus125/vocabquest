-- VocabQuest core schema (plan v2.0, section 14).
-- Ownership on every user table, RLS everywhere, server-only tables for
-- answer keys, battle timelines and AI usage.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 60),
  timezone text not null default 'UTC',
  -- A timezone change applies from the next local day (section 9.1).
  pending_timezone text,
  pending_timezone_from date,
  purpose text check (purpose in ('exam', 'reading', 'language', 'work', 'other')),
  daily_goal_type text not null default 'minutes' check (daily_goal_type in ('minutes', 'questions')),
  daily_goal_value int not null default 10 check (daily_goal_value between 1 and 500),
  native_language text,
  new_words_per_day int not null default 10 check (new_words_per_day between 1 and 100),
  reminders_enabled boolean not null default false,
  reminder_time time not null default '19:00',
  quiet_hours_start time not null default '22:00',
  quiet_hours_end time not null default '08:00',
  weekly_email boolean not null default false,
  timer_setting text not null default 'normal' check (timer_setting in ('normal', 'extended', 'off')),
  theme text not null default 'light' check (theme in ('light', 'dark', 'system')),
  onboarding_done boolean not null default false,
  rival_rating int not null default 1000,
  battles_completed int not null default 0,
  last_reminder_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- Create a profile automatically for each new auth user.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(coalesce(new.email, ''), '@', 1)))
  on conflict (id) do nothing;
  insert into public.streaks (owner_id) values (new.id) on conflict (owner_id) do nothing;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Vocabulary
-- ---------------------------------------------------------------------------
create table public.vocabulary_lists (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '' check (char_length(description) <= 500),
  is_starter_pack boolean not null default false,
  starter_pack_key text,
  -- Future sharing hook (section 23.1).
  shared_from uuid references public.vocabulary_lists (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index vocabulary_lists_owner_idx on public.vocabulary_lists (owner_id);
create trigger vocabulary_lists_touch before update on public.vocabulary_lists
  for each row execute function public.touch_updated_at();

create table public.lexicon_entries (
  id uuid primary key default gen_random_uuid(),
  normalized_text text not null,
  language text not null,
  prompt_version text not null,
  payload jsonb not null,
  model text not null,
  created_at timestamptz not null default now(),
  unique (normalized_text, language, prompt_version)
);
create index lexicon_entries_text_idx on public.lexicon_entries (normalized_text);

create table public.words (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  list_id uuid not null references public.vocabulary_lists (id) on delete cascade,
  text text not null check (char_length(text) between 1 and 100),
  normalized_text text not null,
  language text not null default 'en',
  context_sentence text check (char_length(context_sentence) <= 1000),
  source text check (char_length(source) <= 200),
  user_meaning text check (char_length(user_meaning) <= 1000),
  user_notes text check (char_length(user_notes) <= 2000),
  enrichment_status text not null default 'queued'
    check (enrichment_status in ('queued', 'processing', 'ready', 'needs_review', 'failed')),
  enrichment_note text,
  enrichment_attempts int not null default 0,
  lexicon_entry_id uuid references public.lexicon_entries (id) on delete set null,
  ai_model text,
  prompt_version text,
  suggested_spelling text,
  status_override text check (status_override in ('new', 'learning', 'review', 'mastered')),
  favourite boolean not null default false,
  tags text[] not null default '{}',
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, list_id, normalized_text)
);
create index words_owner_list_idx on public.words (owner_id, list_id);
create index words_normalized_idx on public.words (normalized_text);
create index words_owner_status_idx on public.words (owner_id, enrichment_status);
create trigger words_touch before update on public.words
  for each row execute function public.touch_updated_at();

create table public.word_senses (
  id uuid primary key default gen_random_uuid(),
  word_id uuid not null references public.words (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  sense_key text not null,
  position int not null default 0,
  part_of_speech text not null default '',
  definition text not null check (char_length(definition) between 1 and 1000),
  register text not null default 'neutral',
  usage_note text,
  antonym_note text,
  confidence real not null default 1 check (confidence between 0 and 1),
  is_context_sense boolean not null default false,
  edited_by_user boolean not null default false,
  created_at timestamptz not null default now(),
  unique (word_id, sense_key)
);
create index word_senses_word_idx on public.word_senses (word_id);
create index word_senses_owner_idx on public.word_senses (owner_id);

create table public.word_synonyms (
  id uuid primary key default gen_random_uuid(),
  sense_id uuid not null references public.word_senses (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  text text not null check (char_length(text) between 1 and 100),
  note text
);
create index word_synonyms_sense_idx on public.word_synonyms (sense_id);
create index word_synonyms_owner_idx on public.word_synonyms (owner_id);

create table public.word_antonyms (
  id uuid primary key default gen_random_uuid(),
  sense_id uuid not null references public.word_senses (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  text text not null check (char_length(text) between 1 and 100),
  note text
);
create index word_antonyms_sense_idx on public.word_antonyms (sense_id);
create index word_antonyms_owner_idx on public.word_antonyms (owner_id);

create table public.word_examples (
  id uuid primary key default gen_random_uuid(),
  sense_id uuid not null references public.word_senses (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  text text not null check (char_length(text) between 1 and 500),
  target_form text not null check (char_length(target_form) between 1 and 100),
  source text not null default 'ai' check (source in ('ai', 'user', 'curated'))
);
create index word_examples_sense_idx on public.word_examples (sense_id);
create index word_examples_owner_idx on public.word_examples (owner_id);

create table public.word_extras (
  word_id uuid primary key references public.words (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  ipa text,
  collocations text[] not null default '{}',
  word_family text[] not null default '{}',
  memory_tip text,
  etymology text,
  translation_lang text,
  translation text,
  difficulty text check (difficulty in ('easy', 'medium', 'hard')),
  cefr text,
  -- Fields the user edited; regeneration never overwrites them.
  edited_fields text[] not null default '{}'
);
create index word_extras_owner_idx on public.word_extras (owner_id);

create table public.enrichment_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  word_ids uuid[] not null,
  status text not null default 'queued' check (status in ('queued', 'processing', 'done', 'failed')),
  attempts int not null default 0,
  last_error text,
  run_after timestamptz not null default now(),
  use_strong_model boolean not null default false,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
create index enrichment_jobs_status_idx on public.enrichment_jobs (status, run_after);
create index enrichment_jobs_owner_idx on public.enrichment_jobs (owner_id);

-- ---------------------------------------------------------------------------
-- Scheduling
-- ---------------------------------------------------------------------------
create table public.word_progress (
  word_id uuid primary key references public.words (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  stability double precision not null default 0,
  difficulty double precision not null default 0,
  due_at timestamptz not null default now(),
  reps int not null default 0,
  lapses int not null default 0,
  state smallint not null default 0,
  scheduled_days int not null default 0,
  learning_steps int not null default 0,
  elapsed_days int not null default 0,
  last_review_at timestamptz,
  attempts int not null default 0,
  correct int not null default 0,
  successful_reviews int not null default 0,
  recent_results boolean[] not null default '{}',
  accuracy real not null default 0,
  median_response_ms int
);
create index word_progress_due_idx on public.word_progress (owner_id, due_at);

create table public.review_logs (
  id uuid primary key default gen_random_uuid(),
  word_id uuid not null references public.words (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  rating smallint not null check (rating between 1 and 4),
  question_type text not null,
  response_ms int not null,
  state smallint not null,
  stability double precision not null,
  difficulty double precision not null,
  elapsed_days double precision not null default 0,
  scheduled_days int not null default 0,
  reviewed_at timestamptz not null default now()
);
create index review_logs_owner_idx on public.review_logs (owner_id, reviewed_at);
create index review_logs_word_idx on public.review_logs (word_id, reviewed_at);

create table public.fsrs_params (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  w jsonb not null,
  request_retention real not null default 0.9,
  review_count int not null default 0,
  log_loss_before real,
  log_loss_after real,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Practice
-- ---------------------------------------------------------------------------
create table public.quiz_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  mode text not null check (mode in ('normal', 'review', 'challenge', 'battle', 'drill')),
  smart_kind text check (smart_kind in ('due', 'weak', 'new', 'favourites', 'mixed', 'missed', 'word')),
  list_ids uuid[] not null default '{}',
  difficulty text not null default 'easy' check (difficulty in ('easy', 'medium', 'hard')),
  timed boolean not null default false,
  seconds_per_question int,
  feedback_mode text not null default 'immediate' check (feedback_mode in ('immediate', 'end')),
  status text not null default 'active' check (status in ('active', 'completed', 'abandoned')),
  question_count int not null default 0,
  answered_count int not null default 0,
  correct_count int not null default 0,
  score int not null default 0,
  accuracy real,
  xp_earned int not null default 0,
  duration_ms int,
  local_date date not null,
  question_set_hash text,
  parent_session_id uuid references public.quiz_sessions (id) on delete set null,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  expires_at timestamptz not null default (now() + interval '24 hours')
);
create index quiz_sessions_owner_idx on public.quiz_sessions (owner_id, started_at desc);
create index quiz_sessions_owner_date_idx on public.quiz_sessions (owner_id, local_date);

create table public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.quiz_sessions (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  position int not null,
  type text not null,
  prompt jsonb not null,
  options jsonb not null default '[]',
  word_id uuid references public.words (id) on delete set null,
  sense_id uuid references public.word_senses (id) on delete set null,
  word_ids uuid[] not null default '{}',
  template_version text not null,
  is_first_exposure boolean not null default true,
  unique (session_id, position)
);
create index quiz_questions_session_idx on public.quiz_questions (session_id);
create index quiz_questions_owner_idx on public.quiz_questions (owner_id);

-- Answer keys live in their own table with NO client policies, so they can
-- never be selected by a browser (section 14.1).
create table public.quiz_answer_keys (
  question_id uuid primary key references public.quiz_questions (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  answer jsonb not null,
  explanation text not null default '',
  example text
);
create index quiz_answer_keys_owner_idx on public.quiz_answer_keys (owner_id);

create table public.user_answers (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null unique references public.quiz_questions (id) on delete cascade,
  session_id uuid not null references public.quiz_sessions (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  word_id uuid references public.words (id) on delete set null,
  submitted jsonb not null,
  is_correct boolean not null,
  grade text not null check (grade in ('correct', 'close', 'wrong')),
  response_ms int not null,
  points int not null default 0,
  idempotency_key text not null unique,
  local_date date not null,
  result jsonb not null,
  offline boolean not null default false,
  created_at timestamptz not null default now()
);
create index user_answers_owner_idx on public.user_answers (owner_id, created_at);
create index user_answers_word_day_idx on public.user_answers (owner_id, word_id, local_date);

-- ---------------------------------------------------------------------------
-- Habit and rewards
-- ---------------------------------------------------------------------------
create table public.daily_activity (
  owner_id uuid not null references auth.users (id) on delete cascade,
  local_date date not null,
  minutes real not null default 0,
  questions int not null default 0,
  sessions int not null default 0,
  active boolean not null default false,
  goal_met boolean not null default false,
  words_added int not null default 0,
  words_enriched int not null default 0,
  primary key (owner_id, local_date)
);

create table public.streaks (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  current int not null default 0,
  longest int not null default 0,
  last_active_date date,
  last_covered_date date,
  freezes_available int not null default 0 check (freezes_available between 0 and 2),
  pending_notice text,
  version int not null default 0,
  updated_at timestamptz not null default now()
);

create table public.xp_transactions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  amount int not null check (amount >= 0),
  reason text not null,
  reference_id text not null,
  word_id uuid,
  local_date date not null,
  created_at timestamptz not null default now(),
  unique (owner_id, reason, reference_id)
);
create index xp_transactions_owner_date_idx on public.xp_transactions (owner_id, local_date);

create table public.scoring_config (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table public.achievements (
  id text primary key,
  name text not null,
  description text not null,
  icon text not null default 'star',
  criteria jsonb not null,
  sort int not null default 0
);

create table public.user_achievements (
  owner_id uuid not null references auth.users (id) on delete cascade,
  achievement_id text not null references public.achievements (id) on delete cascade,
  unlocked_at timestamptz not null default now(),
  primary key (owner_id, achievement_id)
);

-- ---------------------------------------------------------------------------
-- AI competition
-- ---------------------------------------------------------------------------
create table public.ai_battles (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid not null unique references public.quiz_sessions (id) on delete cascade,
  level text not null check (level in ('beginner', 'intermediate', 'expert', 'rival')),
  seed bigint not null,
  status text not null default 'active' check (status in ('active', 'completed', 'abandoned')),
  user_score int not null default 0,
  ai_score int not null default 0,
  user_correct int not null default 0,
  ai_correct int not null default 0,
  question_count int not null,
  seconds_per_question int not null,
  outcome text check (outcome in ('win', 'loss', 'draw')),
  rating_before int,
  rating_after int,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  duration_ms int
);
create index ai_battles_owner_idx on public.ai_battles (owner_id, started_at desc);

-- The opponent's pre-computed timeline is server-only (section 7.2).
create table public.ai_battle_timelines (
  battle_id uuid primary key references public.ai_battles (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  params jsonb not null,
  timeline jsonb not null
);

-- ---------------------------------------------------------------------------
-- Quality, notifications, analytics
-- ---------------------------------------------------------------------------
create table public.question_reports (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  question_id uuid references public.quiz_questions (id) on delete set null,
  word_id uuid references public.words (id) on delete set null,
  reason text not null check (reason in ('wrong_answer', 'ambiguous', 'bad_definition', 'bad_example', 'offensive', 'other')),
  comment text check (char_length(comment) <= 1000),
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  created_at timestamptz not null default now(),
  check (question_id is not null or word_id is not null)
);
create index question_reports_status_idx on public.question_reports (status, created_at);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index push_subscriptions_owner_idx on public.push_subscriptions (owner_id);

create table public.weekly_reports (
  owner_id uuid not null references auth.users (id) on delete cascade,
  week_start date not null,
  payload jsonb not null,
  emailed_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (owner_id, week_start)
);

create table public.analytics_events (
  id bigint generated always as identity primary key,
  owner_id uuid references auth.users (id) on delete cascade,
  name text not null,
  props jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index analytics_events_name_idx on public.analytics_events (name, created_at);

create table public.ai_usage (
  id bigint generated always as identity primary key,
  day date not null default (now() at time zone 'utc')::date,
  model text not null,
  purpose text not null,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  words int not null default 0,
  cache_hits int not null default 0,
  latency_ms int,
  ok boolean not null default true,
  error text,
  created_at timestamptz not null default now()
);
create index ai_usage_day_idx on public.ai_usage (day);

create table public.cron_runs (
  id bigint generated always as identity primary key,
  job text not null,
  ok boolean not null,
  detail jsonb not null default '{}',
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

-- Simple fixed-window rate limiter (section 9.4 / 16).
create table public.rate_limits (
  owner_id uuid not null references auth.users (id) on delete cascade,
  bucket text not null,
  window_start timestamptz not null,
  count int not null default 0,
  primary key (owner_id, bucket, window_start)
);

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.vocabulary_lists enable row level security;
alter table public.lexicon_entries enable row level security;
alter table public.words enable row level security;
alter table public.word_senses enable row level security;
alter table public.word_synonyms enable row level security;
alter table public.word_antonyms enable row level security;
alter table public.word_examples enable row level security;
alter table public.word_extras enable row level security;
alter table public.enrichment_jobs enable row level security;
alter table public.word_progress enable row level security;
alter table public.review_logs enable row level security;
alter table public.fsrs_params enable row level security;
alter table public.quiz_sessions enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_answer_keys enable row level security;
alter table public.user_answers enable row level security;
alter table public.daily_activity enable row level security;
alter table public.streaks enable row level security;
alter table public.xp_transactions enable row level security;
alter table public.scoring_config enable row level security;
alter table public.achievements enable row level security;
alter table public.user_achievements enable row level security;
alter table public.ai_battles enable row level security;
alter table public.ai_battle_timelines enable row level security;
alter table public.question_reports enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.weekly_reports enable row level security;
alter table public.analytics_events enable row level security;
alter table public.ai_usage enable row level security;
alter table public.cron_runs enable row level security;
alter table public.rate_limits enable row level security;

-- Profiles: users read their own; all writes go through trusted server code.
create policy "profiles: read own" on public.profiles for select to authenticated
  using (id = (select auth.uid()));

-- User-owned content: full CRUD on own rows.
do $$
declare t text;
begin
  foreach t in array array[
    'vocabulary_lists', 'words', 'word_senses', 'word_synonyms', 'word_antonyms',
    'word_examples', 'word_extras'
  ] loop
    execute format('create policy "%1$s: select own" on public.%1$I for select to authenticated using (owner_id = (select auth.uid()))', t);
    execute format('create policy "%1$s: insert own" on public.%1$I for insert to authenticated with check (owner_id = (select auth.uid()))', t);
    execute format('create policy "%1$s: update own" on public.%1$I for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))', t);
    execute format('create policy "%1$s: delete own" on public.%1$I for delete to authenticated using (owner_id = (select auth.uid()))', t);
  end loop;
end $$;

-- Server-authoritative data: owners may read, only the server writes.
do $$
declare t text;
begin
  foreach t in array array[
    'enrichment_jobs', 'word_progress', 'review_logs', 'fsrs_params', 'quiz_sessions',
    'quiz_questions', 'user_answers', 'daily_activity', 'streaks', 'xp_transactions',
    'user_achievements', 'ai_battles', 'weekly_reports'
  ] loop
    execute format('create policy "%1$s: select own" on public.%1$I for select to authenticated using (owner_id = (select auth.uid()))', t);
  end loop;
end $$;

-- Reports and push subscriptions: own insert/select/delete.
create policy "question_reports: select own" on public.question_reports for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "question_reports: insert own" on public.question_reports for insert to authenticated
  with check (owner_id = (select auth.uid()) and status = 'open');
create policy "push_subscriptions: select own" on public.push_subscriptions for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "push_subscriptions: delete own" on public.push_subscriptions for delete to authenticated
  using (owner_id = (select auth.uid()));

-- Shared read-only reference data.
create policy "lexicon_entries: read" on public.lexicon_entries for select to authenticated using (true);
create policy "scoring_config: read" on public.scoring_config for select to authenticated using (true);
create policy "achievements: read" on public.achievements for select to authenticated using (true);

-- quiz_answer_keys, ai_battle_timelines, analytics_events, ai_usage, cron_runs,
-- rate_limits: RLS enabled with no policies => service role only.

-- Belt and braces: strip direct privileges on server-only tables.
revoke all on public.quiz_answer_keys from anon, authenticated;
revoke all on public.ai_battle_timelines from anon, authenticated;
revoke all on public.ai_usage from anon, authenticated;
revoke all on public.cron_runs from anon, authenticated;
revoke all on public.rate_limits from anon, authenticated;
revoke all on public.analytics_events from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Trusted functions (service role only)
-- ---------------------------------------------------------------------------

-- Atomically claim queued enrichment jobs (one in flight per user).
create or replace function public.claim_enrichment_jobs(p_limit int)
returns setof public.enrichment_jobs
language plpgsql security definer set search_path = public as $$
begin
  return query
  with candidates as (
    select j.id
    from public.enrichment_jobs j
    where j.status = 'queued'
      and j.run_after <= now()
      and not exists (
        select 1 from public.enrichment_jobs p
        where p.owner_id = j.owner_id and p.status = 'processing'
          and p.started_at > now() - interval '5 minutes'
      )
    order by j.created_at
    limit p_limit
    for update skip locked
  )
  update public.enrichment_jobs j
     set status = 'processing', started_at = now(), attempts = j.attempts + 1
    from candidates c
   where j.id = c.id
  returning j.*;
end $$;

-- Requeue jobs whose worker died mid-flight.
create or replace function public.requeue_stale_enrichment_jobs()
returns int language sql security definer set search_path = public as $$
  with s as (
    update public.enrichment_jobs set status = 'queued'
    where status = 'processing' and started_at < now() - interval '5 minutes'
    returning 1
  ) select count(*)::int from s;
$$;

-- Finalise a session in one transaction: status guard, XP ledger entries and
-- daily activity. Returns false if the session was already finalised, which
-- makes completeSession idempotent.
create or replace function public.finalize_session(
  p_session uuid,
  p_owner uuid,
  p_local_date date,
  p_minutes real,
  p_questions int,
  p_correct int,
  p_score int,
  p_accuracy real,
  p_duration_ms int,
  p_counts_as_active boolean,
  p_awards jsonb
) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  a jsonb;
  inserted int;
  total int := 0;
begin
  update public.quiz_sessions
     set status = 'completed', completed_at = now(), answered_count = p_questions,
         correct_count = p_correct, score = p_score, accuracy = p_accuracy, duration_ms = p_duration_ms
   where id = p_session and owner_id = p_owner and status = 'active';
  if not found then
    return false;
  end if;

  for a in select * from jsonb_array_elements(coalesce(p_awards, '[]'::jsonb)) loop
    insert into public.xp_transactions (owner_id, amount, reason, reference_id, word_id, local_date)
    values (p_owner, (a ->> 'amount')::int, a ->> 'reason', a ->> 'reference_id', null, p_local_date)
    on conflict (owner_id, reason, reference_id) do nothing;
    get diagnostics inserted = row_count;
    if inserted > 0 then total := total + (a ->> 'amount')::int; end if;
  end loop;

  update public.quiz_sessions set xp_earned = xp_earned + total where id = p_session;

  insert into public.daily_activity (owner_id, local_date, minutes, questions, sessions, active)
  values (p_owner, p_local_date, p_minutes, p_questions, 1, p_counts_as_active)
  on conflict (owner_id, local_date) do update
     set minutes = public.daily_activity.minutes + excluded.minutes,
         questions = public.daily_activity.questions + excluded.questions,
         sessions = public.daily_activity.sessions + 1,
         active = public.daily_activity.active or excluded.active;
  return true;
end $$;

-- Fixed-window rate limit check. Returns true when the call is allowed.
create or replace function public.rate_limit_hit(p_owner uuid, p_bucket text, p_window_seconds int, p_max int)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  c int;
begin
  insert into public.rate_limits (owner_id, bucket, window_start, count)
  values (p_owner, p_bucket, w, 1)
  on conflict (owner_id, bucket, window_start) do update set count = public.rate_limits.count + 1
  returning count into c;
  delete from public.rate_limits where owner_id = p_owner and bucket = p_bucket and window_start < w - interval '1 day';
  return c <= p_max;
end $$;

-- Increment counters on daily_activity without a read-modify-write race.
create or replace function public.bump_daily_counter(p_owner uuid, p_local_date date, p_field text, p_by int)
returns int language plpgsql security definer set search_path = public as $$
declare v int;
begin
  if p_field not in ('words_added', 'words_enriched') then
    raise exception 'invalid field %', p_field;
  end if;
  execute format(
    'insert into public.daily_activity (owner_id, local_date, %1$I) values ($1, $2, $3)
     on conflict (owner_id, local_date) do update set %1$I = public.daily_activity.%1$I + excluded.%1$I
     returning %1$I', p_field)
  into v using p_owner, p_local_date, p_by;
  return v;
end $$;

revoke execute on function public.claim_enrichment_jobs(int) from public, anon, authenticated;
revoke execute on function public.requeue_stale_enrichment_jobs() from public, anon, authenticated;
revoke execute on function public.finalize_session(uuid, uuid, date, real, int, int, int, real, int, boolean, jsonb) from public, anon, authenticated;
revoke execute on function public.rate_limit_hit(uuid, text, int, int) from public, anon, authenticated;
revoke execute on function public.bump_daily_counter(uuid, date, text, int) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.claim_enrichment_jobs(int) to service_role;
grant execute on function public.requeue_stale_enrichment_jobs() to service_role;
grant execute on function public.finalize_session(uuid, uuid, date, real, int, int, int, real, int, boolean, jsonb) to service_role;
grant execute on function public.rate_limit_hit(uuid, text, int, int) to service_role;
grant execute on function public.bump_daily_counter(uuid, date, text, int) to service_role;

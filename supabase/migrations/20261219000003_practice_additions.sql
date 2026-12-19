-- Practice additions: server-measured response time, re-asks, one daily
-- challenge per local day, and an XP summary helper.

-- Set when the question is first shown; response time is measured on the server.
alter table public.quiz_questions add column served_at timestamptz;
-- A re-ask of a missed word later in the same session points at the original.
alter table public.quiz_questions add column reask_of uuid references public.quiz_questions (id) on delete set null;

create unique index quiz_sessions_one_challenge_per_day
  on public.quiz_sessions (owner_id, local_date) where mode = 'challenge';

create index xp_transactions_word_idx on public.xp_transactions (owner_id, word_id, local_date) where word_id is not null;

create or replace function public.xp_totals(p_owner uuid, p_today date)
returns table (total bigint, today bigint, week bigint)
language sql stable security definer set search_path = public as $$
  select coalesce(sum(amount), 0)::bigint,
         coalesce(sum(amount) filter (where local_date = p_today), 0)::bigint,
         coalesce(sum(amount) filter (where local_date > p_today - 7), 0)::bigint
    from public.xp_transactions
   where owner_id = p_owner;
$$;

revoke execute on function public.xp_totals(uuid, date) from public, anon, authenticated;
grant execute on function public.xp_totals(uuid, date) to service_role;

-- What happened when the session was completed (awards, streak, achievements),
-- so the results page can be reloaded without recomputing anything.
alter table public.quiz_sessions add column outcome jsonb;

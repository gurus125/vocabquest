-- Ownership guards (section 16).
--
-- RLS "insert own" policies check the row's owner_id, but not the owner of
-- the parent it points to: without these triggers a user could attach their
-- own word to someone else's collection id, or report someone else's word.
-- The triggers also protect the service-role path (defence in depth).

create or replace function public.enforce_parent_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  parent_table text := tg_argv[0];
  fk_col text := tg_argv[1];
  parent_id uuid;
  ok boolean;
begin
  execute format('select ($1).%I', fk_col) using new into parent_id;
  if parent_id is null then
    return new;
  end if;
  execute format('select exists (select 1 from public.%I where id = $1 and owner_id = $2)', parent_table)
    using parent_id, new.owner_id into ok;
  if not ok then
    raise exception '% % does not belong to this user', parent_table, parent_id using errcode = '42501';
  end if;
  return new;
end $$;

revoke execute on function public.enforce_parent_owner() from public, anon, authenticated;

create trigger words_list_owner before insert or update of list_id, owner_id on public.words
  for each row execute function public.enforce_parent_owner('vocabulary_lists', 'list_id');
create trigger word_senses_word_owner before insert or update of word_id, owner_id on public.word_senses
  for each row execute function public.enforce_parent_owner('words', 'word_id');
create trigger word_extras_word_owner before insert or update of word_id, owner_id on public.word_extras
  for each row execute function public.enforce_parent_owner('words', 'word_id');
create trigger word_synonyms_sense_owner before insert or update of sense_id, owner_id on public.word_synonyms
  for each row execute function public.enforce_parent_owner('word_senses', 'sense_id');
create trigger word_antonyms_sense_owner before insert or update of sense_id, owner_id on public.word_antonyms
  for each row execute function public.enforce_parent_owner('word_senses', 'sense_id');
create trigger word_examples_sense_owner before insert or update of sense_id, owner_id on public.word_examples
  for each row execute function public.enforce_parent_owner('word_senses', 'sense_id');
create trigger question_reports_word_owner before insert or update of word_id, owner_id on public.question_reports
  for each row execute function public.enforce_parent_owner('words', 'word_id');
create trigger question_reports_question_owner before insert or update of question_id, owner_id on public.question_reports
  for each row execute function public.enforce_parent_owner('quiz_questions', 'question_id');
create trigger word_progress_word_owner before insert or update of word_id, owner_id on public.word_progress
  for each row execute function public.enforce_parent_owner('words', 'word_id');
create trigger quiz_questions_session_owner before insert or update of session_id, owner_id on public.quiz_questions
  for each row execute function public.enforce_parent_owner('quiz_sessions', 'session_id');
create trigger user_answers_question_owner before insert or update of question_id, owner_id on public.user_answers
  for each row execute function public.enforce_parent_owner('quiz_questions', 'question_id');
create trigger ai_battles_session_owner before insert or update of session_id, owner_id on public.ai_battles
  for each row execute function public.enforce_parent_owner('quiz_sessions', 'session_id');

-- Tunable configuration and achievement definitions (sections 7.2, 8, 9.2, 13.3).
-- Values live in the database so they can be changed without a deploy.

insert into public.scoring_config (key, value) values
  ('xp', '{
     "correct": 10,
     "close": 5,
     "after_cap": 2,
     "full_xp_answers_per_word_per_day": 2,
     "speed_bonus_max": 5,
     "perfect_quiz": 30,
     "perfect_quiz_min_questions": 10,
     "daily_goal": 20,
     "daily_challenge": 25,
     "review_cleared": 15,
     "battle_victory": 30,
     "battle_victories_rewarded_per_day": 5,
     "level_size": 500
   }'::jsonb),
  ('opponents', '{
     "beginner":     {"accuracy": 0.55, "min_ms": 7000, "max_ms": 12000},
     "intermediate": {"accuracy": 0.72, "min_ms": 4000, "max_ms": 8000},
     "expert":       {"accuracy": 0.88, "min_ms": 2000, "max_ms": 5000},
     "rival":        {"accuracy_spread": 0.05, "unlock_after_battles": 3, "default_accuracy": 0.7, "default_median_ms": 6000},
     "adjust": {"hard": -0.10, "easy": 0.05, "typed": -0.05},
     "nervousness": {"level": "expert", "penalty": 0.05, "last_questions": 2},
     "seconds_per_question": 20,
     "question_count": 10,
     "elo_k": 32
   }'::jsonb),
  ('quotas', '{
     "enrich_words_per_day": 300,
     "batch_size": 20,
     "inline_max": 5,
     "global_concurrency": 4,
     "import_max_rows": 2000,
     "import_max_bytes": 5242880,
     "daily_ai_budget_usd": 5
   }'::jsonb),
  ('streaks', '{"freeze_every_days": 7, "max_freezes": 2, "min_questions_for_active_day": 5}'::jsonb),
  ('session', '{"mix": {"due": 0.6, "weak": 0.25, "new": 0.15}, "max_questions": 50, "resume_hours": 24, "min_ready_words": 3, "min_matching_words": 4}'::jsonb),
  ('features', '{"listen_and_spell": true, "which_sense": true, "collocation": true, "share_target": true, "weekly_email": true}'::jsonb)
on conflict (key) do nothing;

insert into public.achievements (id, name, description, icon, criteria, sort) values
  ('first_quiz',       'First steps',       'Finish your first quiz.',                         'flag',     '{"type": "sessions_completed", "value": 1}', 1),
  ('words_50',         'Collector',         'Add 50 words to your vocabulary.',                'book',     '{"type": "words_added", "value": 50}', 2),
  ('streak_7',         'One week strong',   'Reach a 7-day streak.',                           'flame',    '{"type": "streak", "value": 7}', 3),
  ('correct_100',      'Century',           'Answer 100 questions correctly.',                 'check',    '{"type": "correct_answers", "value": 100}', 4),
  ('perfect_quiz',     'Flawless',          'Finish a perfect quiz of 10 or more questions.',  'sparkles', '{"type": "perfect_quiz", "value": 1}', 5),
  ('mastered_25',      'Deep roots',        'Master 25 words.',                                'trophy',   '{"type": "mastered_words", "value": 25}', 6),
  ('streak_30',        'Habit formed',      'Reach a 30-day streak.',                          'flame',    '{"type": "streak", "value": 30}', 7),
  ('expert_win',       'Giant slayer',      'Beat the Expert opponent.',                       'swords',   '{"type": "battle_win", "level": "expert"}', 8),
  ('first_battle',     'Into the arena',    'Complete your first AI battle.',                  'swords',   '{"type": "battles_completed", "value": 1}', 9),
  ('review_hero',      'Inbox zero',        'Clear your review queue for the day.',            'inbox',    '{"type": "review_cleared", "value": 1}', 10)
on conflict (id) do nothing;

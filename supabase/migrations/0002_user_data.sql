-- 0002_user_data.sql
-- User-owned tables, mirrors DATABASE_SCHEMA.md §4.

create type public.lesson_status as enum ('locked', 'available', 'completed');
create type public.question_type as enum
  ('fill_blank', 'choose_continuation', 'order_words', 'order_verses', 'listen_choose');
create type public.attempt_kind as enum ('drill', 'final_test', 'review');
create type public.xp_source    as enum ('phase', 'lesson', 'review', 'achievement');

create table public.profiles (
  id                 uuid primary key references auth.users(id) on delete cascade,
  display_name       text check (char_length(display_name) between 1 and 40),
  locale             text not null default 'ar' check (locale in ('ar','en')),
  daily_goal_verses  smallint not null default 3 check (daily_goal_verses between 1 and 20),
  default_reciter_id smallint references quran.reciters(id),
  preferences        jsonb not null default '{}'::jsonb,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table public.user_lesson_progress (
  user_id         uuid not null references public.profiles(id) on delete cascade,
  lesson_id       integer not null references quran.lessons(id) on delete restrict,
  status          public.lesson_status not null default 'available',
  mastery         smallint not null default 0 check (mastery between 0 and 100),
  best_score      numeric(5,2) not null default 0 check (best_score between 0 and 100),
  attempts        smallint not null default 0 check (attempts >= 0),
  started_at      timestamptz,
  completed_at    timestamptz,
  last_studied_at timestamptz,
  updated_at      timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

create table public.review_schedule (
  id               bigint generated always as identity primary key,
  user_id          uuid not null references public.profiles(id) on delete cascade,
  verse_id         integer not null references quran.verses(id) on delete restrict,
  strength         smallint not null default 0 check (strength between 0 and 5),
  ease             numeric(4,2) not null default 2.50 check (ease between 1.30 and 3.00),
  interval_days    smallint not null default 0 check (interval_days >= 0),
  repetitions      smallint not null default 0 check (repetitions >= 0),
  lapses           smallint not null default 0 check (lapses >= 0),
  due_on           date not null default current_date,
  last_reviewed_at timestamptz,
  constraint review_unique_verse unique (user_id, verse_id)
);

create table public.quiz_attempts (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  lesson_id       integer not null references quran.lessons(id) on delete restrict,
  kind            public.attempt_kind not null,
  seed            bigint not null,
  total_questions smallint not null check (total_questions between 1 and 50),
  correct_count   smallint not null check (correct_count between 0 and 50),
  score_pct       numeric(5,2) generated always as
                    (round((correct_count::numeric / nullif(total_questions, 0)) * 100, 2)) stored,
  passed          boolean not null default false,
  xp_awarded      smallint not null default 0 check (xp_awarded >= 0),
  duration_ms     integer check (duration_ms >= 0),
  started_at      timestamptz not null default now(),
  finished_at     timestamptz,
  constraint attempt_correct_le_total check (correct_count <= total_questions)
);

create table public.quiz_attempt_items (
  id            bigint generated always as identity primary key,
  attempt_id    uuid not null references public.quiz_attempts(id) on delete cascade,
  position      smallint not null check (position > 0),
  question_type public.question_type not null,
  verse_key     text not null,
  prompt        jsonb not null,
  user_answer   jsonb not null,
  is_correct    boolean not null,
  response_ms   integer check (response_ms >= 0),
  constraint attempt_items_unique_position unique (attempt_id, position)
);

create table public.achievements (
  id             text primary key,
  title_ar       text not null,
  description_ar text not null,
  category       text not null check (category in ('progress','streak','review','mastery')),
  criteria       jsonb not null,
  icon           text,
  sort_order     smallint not null default 0,
  is_active      boolean not null default true
);

create table public.user_achievements (
  user_id        uuid not null references public.profiles(id) on delete cascade,
  achievement_id text not null references public.achievements(id) on delete restrict,
  unlocked_at    timestamptz not null default now(),
  progress       jsonb not null default '{}'::jsonb,
  primary key (user_id, achievement_id)
);

create table public.daily_activity (
  user_id           uuid not null references public.profiles(id) on delete cascade,
  activity_date     date not null default current_date,
  xp_earned         smallint not null default 0 check (xp_earned >= 0),
  verses_reviewed   smallint not null default 0 check (verses_reviewed >= 0),
  lessons_completed smallint not null default 0 check (lessons_completed >= 0),
  goal_verses       smallint not null default 3,
  goal_met          boolean not null default false,
  primary key (user_id, activity_date)
);

create table public.user_streaks (
  user_id        uuid primary key references public.profiles(id) on delete cascade,
  current_streak integer not null default 0 check (current_streak >= 0),
  longest_streak integer not null default 0 check (longest_streak >= 0),
  last_active_on date,
  freezes_left   smallint not null default 1 check (freezes_left between 0 and 1),
  updated_at     timestamptz not null default now()
);

create table public.xp_events (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  source     public.xp_source not null,
  amount     smallint not null check (amount between 1 and 100),
  ref_type   text not null,
  ref_id     text not null,
  created_at timestamptz not null default now(),
  constraint xp_events_idempotent unique (user_id, source, ref_type, ref_id)
);

create index verses_page_idx          on quran.verses (page_number, id);
create index words_verse_idx           on quran.words (verse_id, position);
create index words_page_position_idx   on quran.words (page_number, position);
create index lessons_surah_idx         on quran.lessons (surah_id, lesson_index);
create index lessons_page_idx          on quran.lessons (page_number);
create index review_due_idx            on public.review_schedule (user_id, due_on);
create index review_verse_idx          on public.review_schedule (user_id, verse_id);
create index attempts_user_lesson_idx  on public.quiz_attempts (user_id, lesson_id, started_at desc);
create index daily_activity_user_idx   on public.daily_activity (user_id, activity_date desc);
create index xp_events_user_idx        on public.xp_events (user_id, created_at desc);
create index progress_user_status_idx  on public.user_lesson_progress (user_id, status);

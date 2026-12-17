-- 0003_functions_views_rls.sql
-- Server-side business logic, RLS and read views (DATABASE_SCHEMA.md §5-§7).

grant usage on schema public to anon, authenticated;

-- 6.1 touch updated_at ------------------------------------------------------

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch before update on public.profiles            for each row execute function public.touch_updated_at();
create trigger progress_touch before update on public.user_lesson_progress for each row execute function public.touch_updated_at();
create trigger streaks_touch  before update on public.user_streaks         for each row execute function public.touch_updated_at();

-- 6.2 profile bootstrap -----------------------------------------------------

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', 'متعلم'))
  on conflict (id) do nothing;

  insert into public.user_streaks (user_id) values (new.id) on conflict do nothing;

  insert into public.user_lesson_progress (user_id, lesson_id, status)
  select new.id, l.id, 'available'
  from quran.lessons l
  where l.is_published and l.surah_id = 2
  order by l.lesson_index
  limit 1
  on conflict do nothing;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 6.3 XP with daily cap and idempotency -------------------------------------

create or replace function public.award_xp(
  p_user_id  uuid,
  p_source   public.xp_source,
  p_amount   smallint,
  p_ref_type text,
  p_ref_id   text,
  p_daily_cap smallint default 200
) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_today  date := current_date;
  v_earned smallint;
  v_grant  smallint;
begin
  if auth.uid() is not null and auth.uid() <> p_user_id then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  insert into public.daily_activity (user_id, activity_date)
  values (p_user_id, v_today)
  on conflict (user_id, activity_date) do nothing;

  select xp_earned into v_earned
  from public.daily_activity
  where user_id = p_user_id and activity_date = v_today
  for update;

  v_grant := greatest(0, least(p_amount, p_daily_cap - v_earned));
  if v_grant = 0 then return 0; end if;

  begin
    insert into public.xp_events (user_id, source, amount, ref_type, ref_id)
    values (p_user_id, p_source, v_grant, p_ref_type, p_ref_id);
  exception when unique_violation then
    return 0;
  end;

  update public.daily_activity
     set xp_earned = xp_earned + v_grant
   where user_id = p_user_id and activity_date = v_today;

  return v_grant;
end;
$$;

-- 6.4 review scheduling (simplified SM-2) -----------------------------------

create or replace function public.apply_review_result(
  p_user_id  uuid,
  p_verse_id integer,
  p_correct  boolean
) returns public.review_schedule
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_row      public.review_schedule;
  v_intervals smallint[] := array[1,3,7,14,30,60];
  v_idx      int;
begin
  if auth.uid() is not null and auth.uid() <> p_user_id then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  insert into public.review_schedule (user_id, verse_id)
  values (p_user_id, p_verse_id)
  on conflict (user_id, verse_id) do nothing;

  select * into v_row from public.review_schedule
  where user_id = p_user_id and verse_id = p_verse_id for update;

  if p_correct then
    v_row.repetitions := v_row.repetitions + 1;
    v_idx := least(v_row.repetitions, array_length(v_intervals, 1));
    v_row.interval_days := v_intervals[v_idx];
    v_row.ease := least(3.00, v_row.ease + 0.05);
    v_row.strength := least(5, v_row.strength + 1);
  else
    v_row.repetitions := 0;
    v_row.lapses := v_row.lapses + 1;
    v_row.interval_days := 1;
    v_row.ease := greatest(1.30, v_row.ease - 0.20);
    v_row.strength := 0;
  end if;

  v_row.due_on := current_date + v_row.interval_days;
  v_row.last_reviewed_at := now();

  update public.review_schedule set
    strength = v_row.strength, ease = v_row.ease, interval_days = v_row.interval_days,
    repetitions = v_row.repetitions, lapses = v_row.lapses, due_on = v_row.due_on,
    last_reviewed_at = v_row.last_reviewed_at
  where id = v_row.id
  returning * into v_row;

  return v_row;
end;
$$;

-- 6.5 submit a complete attempt --------------------------------------------

create or replace function public.submit_attempt(
  p_lesson_id integer,
  p_kind      public.attempt_kind,
  p_seed      bigint,
  p_items     jsonb,
  p_started_at timestamptz,
  p_duration_ms integer
) returns jsonb
language plpgsql security definer set search_path = public, quran, pg_temp as $$
declare
  v_user      uuid := auth.uid();
  v_attempt   uuid;
  v_total     smallint;
  v_correct   smallint;
  v_lesson    quran.lessons;
  v_xp        integer := 0;
  v_passed    boolean;
  v_streak    integer;
  v_mastery   smallint;
begin
  if v_user is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  select * into v_lesson from quran.lessons where id = p_lesson_id and is_published;
  if not found then
    raise exception 'lesson not found' using errcode = 'P0002';
  end if;

  v_total := jsonb_array_length(p_items);
  if v_total = 0 then
    raise exception 'empty attempt' using errcode = '22023';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_items) e
    where not exists (
      select 1 from quran.lesson_verses lv
      join quran.verses v on v.id = lv.verse_id
      where lv.lesson_id = p_lesson_id and v.verse_key = e->>'verse_key'
    )
  ) then
    raise exception 'attempt item outside lesson scope' using errcode = '22023';
  end if;

  select count(*) filter (where (e->>'is_correct')::boolean) into v_correct
  from jsonb_array_elements(p_items) e;

  v_passed := (v_correct::numeric / v_total) * 100 >= 80;

  insert into public.quiz_attempts
    (user_id, lesson_id, kind, seed, total_questions, correct_count, passed, started_at, finished_at, duration_ms)
  values
    (v_user, p_lesson_id, p_kind, p_seed, v_total, v_correct, v_passed, p_started_at, now(), p_duration_ms)
  returning id into v_attempt;

  insert into public.quiz_attempt_items
    (attempt_id, position, question_type, verse_key, prompt, user_answer, is_correct, response_ms)
  select v_attempt, (e->>'position')::smallint, (e->>'question_type')::public.question_type,
         e->>'verse_key', coalesce(e->'prompt','{}'::jsonb), coalesce(e->'user_answer','{}'::jsonb),
         (e->>'is_correct')::boolean, nullif(e->>'response_ms','')::integer
  from jsonb_array_elements(p_items) e;

  v_xp := public.award_xp(v_user, 'lesson', (case when p_kind = 'final_test' then 20 else 5 end)::smallint,
                          'lesson', p_lesson_id::text);

  insert into public.user_lesson_progress (user_id, lesson_id, status, attempts, best_score, started_at, last_studied_at)
  values (v_user, p_lesson_id, 'available', 1, greatest(0, (v_correct::numeric / v_total) * 100), now(), now())
  on conflict (user_id, lesson_id) do update set
    attempts = public.user_lesson_progress.attempts + 1,
    best_score = greatest(public.user_lesson_progress.best_score, excluded.best_score),
    last_studied_at = now();

  if v_passed then
    update public.user_lesson_progress
       set status = 'completed', completed_at = coalesce(completed_at, now())
     where user_id = v_user and lesson_id = p_lesson_id;

    update public.user_lesson_progress
       set status = 'available'
     where user_id = v_user
       and status = 'locked'
       and lesson_id = (
         select l2.id from quran.lessons l2
         where l2.edition_id = v_lesson.edition_id
           and l2.surah_id  = v_lesson.surah_id
           and l2.lesson_index = v_lesson.lesson_index + 1
         limit 1
       );
  end if;

  select coalesce(round(avg(r.strength) * 20), 0)::smallint into v_mastery
  from quran.lesson_verses lv
  left join public.review_schedule r on r.verse_id = lv.verse_id and r.user_id = v_user
  where lv.lesson_id = p_lesson_id;

  v_mastery := least(100, round(
    0.5 * v_mastery + 0.5 * (v_correct::numeric / v_total) * 100
  ))::smallint;

  update public.user_lesson_progress
     set mastery = greatest(mastery, v_mastery)
   where user_id = v_user and lesson_id = p_lesson_id;

  insert into public.user_streaks (user_id, current_streak, longest_streak, last_active_on)
  values (v_user, 1, 1, current_date)
  on conflict (user_id) do update set
    current_streak = case
      when public.user_streaks.last_active_on = current_date then public.user_streaks.current_streak
      when public.user_streaks.last_active_on = current_date - 1 then public.user_streaks.current_streak + 1
      else 1 end,
    longest_streak = greatest(public.user_streaks.longest_streak,
      case
        when public.user_streaks.last_active_on = current_date then public.user_streaks.current_streak
        when public.user_streaks.last_active_on = current_date - 1 then public.user_streaks.current_streak + 1
        else 1 end),
    last_active_on = current_date;

  select current_streak into v_streak from public.user_streaks where user_id = v_user;

  return jsonb_build_object(
    'attempt_id', v_attempt,
    'total', v_total,
    'correct', v_correct,
    'score_pct', round((v_correct::numeric / v_total) * 100, 2),
    'passed', v_passed,
    'xp_awarded', v_xp,
    'mastery', v_mastery,
    'streak', v_streak
  );
end;
$$;

revoke all on function public.submit_attempt(integer, public.attempt_kind, bigint, jsonb, timestamptz, integer) from anon;
grant execute on function public.submit_attempt(integer, public.attempt_kind, bigint, jsonb, timestamptz, integer) to authenticated;
grant execute on function public.apply_review_result(uuid, integer, boolean) to authenticated;
revoke all on function public.award_xp(uuid, public.xp_source, smallint, text, text, smallint) from anon, authenticated;

-- 5. RLS --------------------------------------------------------------------

alter table public.profiles             enable row level security;
alter table public.user_lesson_progress enable row level security;
alter table public.review_schedule      enable row level security;
alter table public.quiz_attempts        enable row level security;
alter table public.quiz_attempt_items   enable row level security;
alter table public.achievements         enable row level security;
alter table public.user_achievements    enable row level security;
alter table public.daily_activity       enable row level security;
alter table public.user_streaks         enable row level security;
alter table public.xp_events            enable row level security;

create policy profiles_select_own on public.profiles for select to authenticated using (auth.uid() = id);
create policy profiles_update_own on public.profiles for update to authenticated
  using (auth.uid() = id) with check (auth.uid() = id);
create policy profiles_insert_own on public.profiles for insert to authenticated with check (auth.uid() = id);

create policy progress_select_own on public.user_lesson_progress for select to authenticated using (auth.uid() = user_id);
create policy progress_write_own  on public.user_lesson_progress for all    to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy review_select_own on public.review_schedule for select to authenticated using (auth.uid() = user_id);
create policy review_write_own  on public.review_schedule for all    to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy attempts_select_own on public.quiz_attempts for select to authenticated using (auth.uid() = user_id);
create policy attempts_insert_own on public.quiz_attempts for insert to authenticated with check (auth.uid() = user_id);

create policy attempt_items_select_own on public.quiz_attempt_items for select to authenticated
  using (exists (select 1 from public.quiz_attempts a where a.id = attempt_id and a.user_id = auth.uid()));
create policy attempt_items_insert_own on public.quiz_attempt_items for insert to authenticated
  with check (exists (select 1 from public.quiz_attempts a where a.id = attempt_id and a.user_id = auth.uid()));

create policy achievements_read_all on public.achievements for select to anon, authenticated using (is_active);
create policy user_achievements_select_own on public.user_achievements for select to authenticated using (auth.uid() = user_id);

create policy daily_select_own  on public.daily_activity for select to authenticated using (auth.uid() = user_id);
create policy streak_select_own on public.user_streaks   for select to authenticated using (auth.uid() = user_id);
create policy xp_select_own     on public.xp_events      for select to authenticated using (auth.uid() = user_id);

grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant select on public.achievements to anon;

-- 7. Read views -------------------------------------------------------------

create view public.v_lesson_catalog
with (security_invoker = true) as
select
  l.id            as lesson_id,
  l.surah_id,
  l.lesson_index,
  l.unit_index,
  l.page_number,
  l.half,
  l.from_verse_key,
  l.to_verse_key,
  l.verse_count,
  coalesce(p.status, 'locked') as status,
  coalesce(p.mastery, 0)       as mastery,
  coalesce(p.best_score, 0)    as best_score,
  p.last_studied_at
from quran.lessons l
left join public.user_lesson_progress p
  on p.lesson_id = l.id and p.user_id = auth.uid()
where l.is_published;

create view public.v_surah_progress
with (security_invoker = true) as
select
  l.surah_id,
  count(*)                                                        as total_lessons,
  count(*) filter (where p.status = 'completed')                   as completed_lessons,
  round(100.0 * count(*) filter (where p.status = 'completed') / count(*), 1) as progress_pct
from quran.lessons l
left join public.user_lesson_progress p
  on p.lesson_id = l.id and p.user_id = auth.uid()
where l.is_published
group by l.surah_id;

create view public.v_due_reviews
with (security_invoker = true) as
select r.user_id, r.verse_id, v.verse_key, r.strength, r.due_on, r.interval_days
from public.review_schedule r
join quran.verses v on v.id = r.verse_id
where r.user_id = auth.uid() and r.due_on <= current_date;

grant select on public.v_lesson_catalog, public.v_surah_progress, public.v_due_reviews
  to authenticated;

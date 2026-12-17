# DATABASE_SCHEMA.md — مخطط قاعدة البيانات

> PostgreSQL (Supabase). مبدأ التصميم: **فصل تام بين محتوى القرآن المرجعي وبيانات المستخدم**، على مستوى الـ schema والصلاحيات.
> الملف يحتوي DDL قابلًا للتنفيذ، ويُعامل كمرجع الترحيلات (migrations) الأول.
>
> **تحديث ٢٠٢٦-١١-٢٩:** النص المعتمد Tanzil Uthmani 1.1 (`edition = tanzil-uthmani-1.1`, `script = uthmani`). أُزيلت أعمدة `text_qpc_hafs` و`line_number` و`line_from`/`line_to` و`line_count` و`hizb_*`؛ الكلمة صارت `words.text`، والدروس نطاقات آيات مجمَّدة. المخطط ما زال قبل أول نشر، لذلك عُدّلت الترحيلات في مكانها بدل إضافة ترحيل جديد.

---

## 1. المبادئ

| المبدأ | التنفيذ |
|---|---|
| البيانات القرآنية مرجعية | schema اسمه `quran` — قراءة فقط للتطبيق، والكتابة فقط عبر سكربت الاستيراد |
| بيانات المستخدم منفصلة | schema `public` — محمية بـ RLS ومربوطة بـ `auth.uid()` |
| لا نص قرآني مُعدَّل | لا يوجد عمود `distractor`/`prompt_text` يحتوي آية مبتورة؛ الأسئلة تخزّن **مراجع** (مؤشرات كلمات، مفاتيح آيات) |
| كل شيء قابل للتدقيق | `quran.import_runs` + `public.xp_events` + `public.quiz_attempts` |
| الحسابات في الخادم | XP، السلسلة، الإتقان تُحسب في دوال Postgres، لا يرسلها العميل |

المخططات (schemas):
```
quran   → surahs, editions, pages, verses, words, reciters, lessons, lesson_verses, import_runs
public  → profiles, user_lesson_progress, review_schedule, quiz_attempts, quiz_attempt_items,
          achievements, user_achievements, daily_activity, user_streaks, xp_events
```

> ملاحظة Supabase: `quran` يجب إضافته إلى *Exposed schemas* (API Settings) أو تُقرأ البيانات عبر `supabase.schema('quran')`. لا نستخدم `security definer` للقراءة العامة بلا داعٍ.

---

## 2. مخطط العلاقات

```mermaid
erDiagram
  EDITIONS ||--o{ PAGES : "has"
  EDITIONS ||--o{ LESSONS : "organizes"
  SURAHS ||--o{ VERSES : "contains"
  SURAHS ||--o{ LESSONS : "split into"
  PAGES ||--o{ VERSES : "prints"
  VERSES ||--o{ WORDS : "consists of"
  LESSONS ||--o{ LESSON_VERSES : "includes"
  VERSES ||--o{ LESSON_VERSES : "appears in"
  LESSONS ||--o{ QUIZ_ATTEMPTS : "tested by"
  QUIZ_ATTEMPTS ||--o{ QUIZ_ATTEMPT_ITEMS : "contains"
  PROFILES ||--o{ USER_LESSON_PROGRESS : "tracks"
  PROFILES ||--o{ REVIEW_SCHEDULE : "schedules"
  PROFILES ||--o{ QUIZ_ATTEMPTS : "makes"
  PROFILES ||--o{ USER_ACHIEVEMENTS : "earns"
  PROFILES ||--o{ DAILY_ACTIVITY : "logs"
  PROFILES ||--|| USER_STREAKS : "keeps"
  ACHIEVEMENTS ||--o{ USER_ACHIEVEMENTS : "unlocked as"
```

---

## 3. DDL — المحتوى المرجعي (`quran`)

```sql
create extension if not exists pgcrypto;

create schema if not exists quran;

-- Supabase يوفّر هذه الأدوار؛ تُنشأ هنا لتشغيل الملف محليًا على Postgres خام
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

create type quran.revelation_place as enum ('makkah', 'madinah');
create type quran.lesson_half     as enum ('full', 'top', 'bottom');

-- 1) السور
create table quran.surahs (
  id                smallint primary key check (id between 1 and 114),
  name_ar           text not null,
  name_latin        text not null,
  name_en           text,
  verses_count      smallint not null check (verses_count > 0),
  revelation_place  quran.revelation_place not null,
  page_start        smallint not null check (page_start between 1 and 604),
  page_end          smallint not null check (page_end between 1 and 604),
  constraint surahs_pages_order check (page_end >= page_start)
);

-- 2) إصدار المصحف (تثبيت الهوية: أي طبعة وأي مصدر وأي بصمة)
create table quran.editions (
  id               text primary key,                 -- 'tanzil-uthmani-1.1'
  name_ar          text not null,                    -- 'مصحف المدينة — رواية حفص عن عاصم (نص عثماني)'
  mushaf_id        smallint not null,                -- 1 = ترقيم صفحات المصحف المدني (604)
  script           text not null,                    -- 'uthmani'
  pages_count      smallint not null check (pages_count = 604),
  source_name      text not null,                    -- 'Tanzil Project — Quran Text (Uthmani)'
  source_url       text not null,
  source_version   text not null,                    -- 'Uthmani 1.1 (Feb 2021), marks=true&rub=true'
  imported_at      timestamptz not null default now(),
  checksum_sha256  text not null check (checksum_sha256 ~ '^[a-f0-9]{64}$'),
  source_sha256    text not null check (source_sha256 ~ '^[a-f0-9]{64}$'),  -- بصمة ملف Tanzil
  license_note     text not null
);

-- 3) صفحات المصحف (حدود الآيات لكل صفحة كما هي في الطبعة)
create table quran.pages (
  edition_id      text not null references quran.editions(id) on delete restrict,
  page_number     smallint not null check (page_number between 1 and 604),
  juz_number      smallint not null check (juz_number between 1 and 30),
  first_verse_key text not null,
  last_verse_key  text not null,
  primary key (edition_id, page_number)
);

-- 4) الآيات (النص المعتمد — لا يُعدّل)
create table quran.verses (
  id             integer primary key check (id between 1 and 6236),  -- الرقم العام للآية
  surah_id       smallint not null references quran.surahs(id),
  ayah_number    smallint not null check (ayah_number > 0),
  verse_key      text not null unique,                -- '2:255'
  text_uthmani   text not null,                       -- نص Tanzil العثماني المعتمد
  page_number    smallint not null check (page_number between 1 and 604),
  juz_number     smallint not null check (juz_number between 1 and 30),
  sajda          boolean not null default false,
  constraint verses_key_matches_numbers
    check (verse_key = surah_id::text || ':' || ayah_number::text),
  constraint verses_unique_position unique (surah_id, ayah_number),
  constraint verses_text_not_blank check (length(btrim(text_uthmani)) > 0)
);

-- 5) الكلمات (الوحدة التي تُبنى منها كل الأسئلة)
create table quran.words (
  id           bigint generated always as identity primary key,
  verse_id     integer not null references quran.verses(id) on delete restrict,
  position     smallint not null check (position > 0),
  -- كلمة Tanzil كما وردت؛ قد تحمل مسافة داخلية (رمز وقفي مستقل أو 2:181)
  text         text not null check (length(text) > 0),
  page_number  smallint not null check (page_number between 1 and 604),
  constraint words_unique_position unique (verse_id, position)
);

-- 6) القرّاء ومصدر الصوت
create table quran.reciters (
  id               smallint primary key,
  name_ar          text not null,
  name_en          text,
  style            text,                              -- 'Murattal' | 'Mujawwad' | 'Muallim'
  provider         text not null,                     -- 'quran-cdn' | 'islamic-network'
  audio_template   text not null,                     -- يحتوي {surah} {ayah} {global} {bitrate}
  bitrate_kbps     smallint,
  license_note     text not null
);

-- 7) الدروس (نصف صفحة، حدودها عند أقرب حد آية)
create table quran.lessons (
  id             integer generated always as identity primary key,
  edition_id     text not null references quran.editions(id) on delete restrict,
  surah_id       smallint not null references quran.surahs(id),
  lesson_index   smallint not null check (lesson_index > 0),
  unit_index     smallint not null check (unit_index > 0),
  page_number    smallint not null check (page_number between 1 and 604),
  half           quran.lesson_half not null,
  from_verse_key text not null,
  to_verse_key   text not null,
  from_verse_id  integer not null references quran.verses(id),
  to_verse_id    integer not null references quran.verses(id),
  verse_count    smallint not null check (verse_count > 0),
  -- لا أرقام أسطر: لا مصدر مرخّص يوفّرها؛ half تجميع تقريبي لا تخطيط سطري
  split_policy   text not null default 'verse-range-frozen',
  is_published   boolean not null default false,
  created_at     timestamptz not null default now(),
  constraint lessons_unique_index unique (edition_id, surah_id, lesson_index),
  constraint lessons_unique_page_half unique (edition_id, page_number, half),
  constraint lessons_range_order check (from_verse_id <= to_verse_id)
);

-- 8) آيات كل درس (الترتيب هو ترتيب الحفظ)
create table quran.lesson_verses (
  lesson_id integer not null references quran.lessons(id) on delete cascade,
  verse_id  integer not null references quran.verses(id) on delete restrict,
  position  smallint not null check (position > 0),
  primary key (lesson_id, verse_id),
  constraint lesson_verses_unique_position unique (lesson_id, position)
);

-- 9) سجل الاستيراد (تدقيق)
create table quran.import_runs (
  id             bigint generated always as identity primary key,
  edition_id     text not null references quran.editions(id),
  source         text not null,
  source_version text not null,
  started_at     timestamptz not null default now(),
  finished_at    timestamptz,
  status         text not null check (status in ('running','succeeded','failed')),
  stats          jsonb not null default '{}'::jsonb,   -- {pages:48, verses:286, words:6116, lessons:94}
  checksum       text
);
```

### 3.1 منع أي تعديل على المحتوى

```sql
create or replace function quran.forbid_mutation()
returns trigger
language plpgsql
as $$
begin
  if coalesce(current_setting('quran.import_mode', true), 'off') <> 'on' then
    raise exception
      'Quran content is read-only (%.% / %). Use scripts/import-quran.ts.',
      tg_table_schema, tg_table_name, tg_op
      using errcode = '42501',
            hint = 'Set quran.import_mode = on inside the import transaction.';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger verses_readonly    before insert or update or delete on quran.verses        for each row execute function quran.forbid_mutation();
create trigger words_readonly     before insert or update or delete on quran.words         for each row execute function quran.forbid_mutation();
create trigger lessons_readonly   before insert or update or delete on quran.lessons       for each row execute function quran.forbid_mutation();
create trigger pages_readonly     before insert or update or delete on quran.pages         for each row execute function quran.forbid_mutation();
create trigger editions_readonly  before insert or update or delete on quran.editions      for each row execute function quran.forbid_mutation();
create trigger surahs_readonly    before insert or update or delete on quran.surahs        for each row execute function quran.forbid_mutation();
create trigger reciters_readonly  before insert or update or delete on quran.reciters      for each row execute function quran.forbid_mutation();
```

> حتى `service_role` لا يستطيع التعديل خارج معاملة الاستيراد. هذا يحوّل «سياسة» إلى «قيد تقني».

### 3.2 صلاحيات القراءة

```sql
alter table quran.surahs        enable row level security;
alter table quran.editions      enable row level security;
alter table quran.pages         enable row level security;
alter table quran.verses        enable row level security;
alter table quran.words         enable row level security;
alter table quran.reciters      enable row level security;
alter table quran.lessons       enable row level security;
alter table quran.lesson_verses enable row level security;
alter table quran.import_runs   enable row level security;

create policy quran_read_surahs        on quran.surahs        for select to anon, authenticated using (true);
create policy quran_read_editions      on quran.editions      for select to anon, authenticated using (true);
create policy quran_read_pages         on quran.pages         for select to anon, authenticated using (true);
create policy quran_read_verses        on quran.verses        for select to anon, authenticated using (true);
create policy quran_read_words         on quran.words         for select to anon, authenticated using (true);
create policy quran_read_reciters      on quran.reciters      for select to anon, authenticated using (true);
create policy quran_read_lessons       on quran.lessons       for select to anon, authenticated using (is_published);
create policy quran_read_lesson_verses on quran.lesson_verses for select to anon, authenticated using (true);

-- لا سياسات كتابة إطلاقًا — ومع ذلك نسحب الصلاحيات صراحةً (دفاع بطبقتين)
revoke insert, update, delete, truncate on all tables in schema quran from anon, authenticated;
grant  select on all tables in schema quran to anon, authenticated;
```

---

## 4. DDL — بيانات المستخدم (`public`)

```sql
create type public.lesson_status as enum ('locked', 'available', 'completed');
create type public.question_type as enum
  ('fill_blank', 'choose_continuation', 'order_words', 'order_verses', 'listen_choose');
create type public.attempt_kind as enum ('drill', 'final_test', 'review');
create type public.xp_source    as enum ('phase', 'lesson', 'review', 'achievement');

-- 1) الملف الشخصي (مرآة auth.users)
create table public.profiles (
  id                 uuid primary key references auth.users(id) on delete cascade,
  display_name       text check (char_length(display_name) between 1 and 40),
  locale             text not null default 'ar' check (locale in ('ar','en')),
  daily_goal_verses  smallint not null default 3 check (daily_goal_verses between 1 and 20),
  default_reciter_id smallint references quran.reciters(id),
  preferences        jsonb not null default '{}'::jsonb,   -- خط، تكرار افتراضي، تقليل الحركة
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

-- 2) تقدم المستخدم في الدروس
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

-- 3) جدول المراجعة (قوة كل آية وميعاد استحقاقها)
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

-- 4) محاولات الاختبار
create table public.quiz_attempts (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  lesson_id       integer not null references quran.lessons(id) on delete restrict,
  kind            public.attempt_kind not null,
  seed            bigint not null,                    -- بذرة توليد الأسئلة (لإعادة العرض)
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

-- 5) أسئلة المحاولة (مراجع فقط — لا نص مُعدَّل)
create table public.quiz_attempt_items (
  id            bigint generated always as identity primary key,
  attempt_id    uuid not null references public.quiz_attempts(id) on delete cascade,
  position      smallint not null check (position > 0),
  question_type public.question_type not null,
  verse_key     text not null,
  prompt        jsonb not null,   -- {wordIndexes:[...], choices:["نص أصلي", ...], order:[..]}
  user_answer   jsonb not null,
  is_correct    boolean not null,
  response_ms   integer check (response_ms >= 0),
  constraint attempt_items_unique_position unique (attempt_id, position)
);

-- 6) الإنجازات
create table public.achievements (
  id            text primary key,                     -- 'first_lesson'
  title_ar      text not null,
  description_ar text not null,
  category      text not null check (category in ('progress','streak','review','mastery')),
  criteria      jsonb not null,                        -- {type:'lessons_completed', value:1}
  icon          text,
  sort_order    smallint not null default 0,
  is_active     boolean not null default true
);

create table public.user_achievements (
  user_id        uuid not null references public.profiles(id) on delete cascade,
  achievement_id text not null references public.achievements(id) on delete restrict,
  unlocked_at    timestamptz not null default now(),
  progress       jsonb not null default '{}'::jsonb,
  primary key (user_id, achievement_id)
);

-- 7) النشاط اليومي والهدف
create table public.daily_activity (
  user_id            uuid not null references public.profiles(id) on delete cascade,
  activity_date      date not null default current_date,
  xp_earned          smallint not null default 0 check (xp_earned >= 0),
  verses_reviewed    smallint not null default 0 check (verses_reviewed >= 0),
  lessons_completed  smallint not null default 0 check (lessons_completed >= 0),
  goal_verses        smallint not null default 3,
  goal_met           boolean not null default false,
  primary key (user_id, activity_date)
);

-- 8) السلسلة
create table public.user_streaks (
  user_id        uuid primary key references public.profiles(id) on delete cascade,
  current_streak integer not null default 0 check (current_streak >= 0),
  longest_streak integer not null default 0 check (longest_streak >= 0),
  last_active_on date,
  freezes_left   smallint not null default 1 check (freezes_left between 0 and 1),
  updated_at     timestamptz not null default now()
);

-- 9) سجل النقاط (قابل للتدقيق + منع التكرار)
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
```

### 4.1 الفهارس

```sql
create index verses_page_idx            on quran.verses (page_number, id);
create index words_verse_idx            on quran.words (verse_id, position);
create index words_page_position_idx    on quran.words (page_number, position);
create index lessons_surah_idx          on quran.lessons (surah_id, lesson_index);
create index lessons_page_idx           on quran.lessons (page_number);
create index review_due_idx             on public.review_schedule (user_id, due_on);
create index review_verse_idx           on public.review_schedule (user_id, verse_id);
create index attempts_user_lesson_idx   on public.quiz_attempts (user_id, lesson_id, started_at desc);
create index daily_activity_user_idx    on public.daily_activity (user_id, activity_date desc);
create index xp_events_user_idx         on public.xp_events (user_id, created_at desc);
create index progress_user_status_idx   on public.user_lesson_progress (user_id, status);
```

---

## 5. RLS لبيانات المستخدم

القاعدة: كل جدول يحمل `user_id`، والسياسة `auth.uid() = user_id` للقراءة والكتابة. `quiz_attempt_items` يُربط بالمحاولة.

```sql
alter table public.profiles            enable row level security;
alter table public.user_lesson_progress enable row level security;
alter table public.review_schedule     enable row level security;
alter table public.quiz_attempts       enable row level security;
alter table public.quiz_attempt_items  enable row level security;
alter table public.achievements        enable row level security;
alter table public.user_achievements   enable row level security;
alter table public.daily_activity      enable row level security;
alter table public.user_streaks        enable row level security;
alter table public.xp_events           enable row level security;

-- profiles: المستخدم يرى ويعدّل ملفه فقط
create policy profiles_select_own on public.profiles for select to authenticated using (auth.uid() = id);
create policy profiles_update_own on public.profiles for update to authenticated
  using (auth.uid() = id) with check (auth.uid() = id);
create policy profiles_insert_own on public.profiles for insert to authenticated with check (auth.uid() = id);

-- تقدم الدروس
create policy progress_select_own on public.user_lesson_progress for select to authenticated using (auth.uid() = user_id);
create policy progress_write_own  on public.user_lesson_progress for all    to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- المراجعة
create policy review_select_own on public.review_schedule for select to authenticated using (auth.uid() = user_id);
create policy review_write_own  on public.review_schedule for all    to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- المحاولات: إنشاء وقراءة فقط (لا تعديل بعد الإرسال)
create policy attempts_select_own on public.quiz_attempts for select to authenticated using (auth.uid() = user_id);
create policy attempts_insert_own on public.quiz_attempts for insert to authenticated with check (auth.uid() = user_id);

create policy attempt_items_select_own on public.quiz_attempt_items for select to authenticated
  using (exists (select 1 from public.quiz_attempts a where a.id = attempt_id and a.user_id = auth.uid()));
create policy attempt_items_insert_own on public.quiz_attempt_items for insert to authenticated
  with check (exists (select 1 from public.quiz_attempts a where a.id = attempt_id and a.user_id = auth.uid()));

-- Achievements: الكتالوج عام للقراءة، والتقدم للمستخدم فقط
create policy achievements_read_all on public.achievements for select to anon, authenticated using (is_active);
create policy user_achievements_select_own on public.user_achievements for select to authenticated using (auth.uid() = user_id);

-- النشاط والسلسلة والنقاط: قراءة للمستخدم، والكتابة عبر الدوال فقط
create policy daily_select_own  on public.daily_activity for select to authenticated using (auth.uid() = user_id);
create policy streak_select_own on public.user_streaks   for select to authenticated using (auth.uid() = user_id);
create policy xp_select_own     on public.xp_events      for select to authenticated using (auth.uid() = user_id);
```

> `daily_activity` و`user_streaks` و`xp_events` و`quiz_attempt_items` **بلا سياسة تحديث/إدراج مباشرة** للمستخدم: تُكتب فقط داخل دوال `security definer`. هذا يمنع تزوير النقاط من المتصفح.

---

## 6. الدوال (منطق الأعمال في القاعدة)

```sql
-- 6.1 تحديث updated_at
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch   before update on public.profiles            for each row execute function public.touch_updated_at();
create trigger progress_touch   before update on public.user_lesson_progress for each row execute function public.touch_updated_at();
create trigger streaks_touch    before update on public.user_streaks         for each row execute function public.touch_updated_at();

-- 6.2 إنشاء ملف شخصي تلقائيًا عند التسجيل
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', 'متعلم'))
  on conflict (id) do nothing;

  insert into public.user_streaks (user_id) values (new.id) on conflict do nothing;

  -- الدرس الأول متاح افتراضيًا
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

-- 6.3 منح XP بحد يومي ومنع التكرار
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
    return 0;  -- العملية نفسها مُنحت سابقًا (idempotent)
  end;

  update public.daily_activity
     set xp_earned = xp_earned + v_grant
   where user_id = p_user_id and activity_date = v_today;

  return v_grant;
end;
$$;

-- 6.4 تطبيق نتيجة مراجعة آية (SM-2 مبسّط)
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

-- 6.5 إرسال محاولة كاملة (النقاط والإتقان والسلسلة على الخادم)
create or replace function public.submit_attempt(
  p_lesson_id integer,
  p_kind      public.attempt_kind,
  p_seed      bigint,
  p_items     jsonb,             -- [{question_type, verse_key, prompt, user_answer, is_correct, response_ms}]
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

  -- كل عنصر يجب أن يخص آية من آيات الدرس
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

  -- XP (يُمنح مرة واحدة لكل درس/نوع محاولة)
  v_xp := public.award_xp(v_user, 'lesson', (case when p_kind = 'final_test' then 20 else 5 end)::smallint,
                          'lesson', p_lesson_id::text);

  -- تقدم الدرس وحالته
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

    -- فتح الدرس التالي في نفس السورة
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

  -- إتقان = نصفه من نتيجة المحاولة ونصفه من قوة المراجعة (وفق PROJECT_SPEC §7)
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

  -- السلسلة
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
```

> **ملاحظة أمان صريحة:** الخادم يتحقق من أن كل سؤال يخص الدرس، ويعيد حساب النتيجة وXP، لكنه لا يعيد توليد الأسئلة للتحقق من `is_correct`. التلاعب ممكن نظريًا من عميل معدَّل. مقبول في تطبيق تعليمي بلا منافسة أو مكافآت مالية — ومسجَّل كخطر في `DATA_SOURCES.md`/§9. البديل المستقبلي: تحقق خادمي بإعادة توليد الأسئلة من نفس البذرة.

---

## 7. طرق العرض (Views)

```sql
-- كتالوج الدروس مع تقدم المستخدم الحالي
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

-- تقدم السورة (نسبة الإتمام)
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

-- المراجعات المستحقة اليوم
create view public.v_due_reviews
with (security_invoker = true) as
select r.user_id, r.verse_id, v.verse_key, r.strength, r.due_on, r.interval_days
from public.review_schedule r
join quran.verses v on v.id = r.verse_id
where r.user_id = auth.uid() and r.due_on <= current_date;
```

---

## 8. الاستيراد والتحقق

```sql
begin;
set local quran.import_mode = 'on';
-- upsert: surahs → editions → pages → verses → words → lessons → lesson_verses
insert into quran.editions (id, name_ar, mushaf_id, script, pages_count,
                            source_name, source_url, source_version,
                            checksum_sha256, source_sha256, license_note)
values ('tanzil-uthmani-1.1', 'مصحف المدينة — رواية حفص عن عاصم (نص عثماني)', 1, 'uthmani', 604,
        'Tanzil Project — Quran Text (Uthmani)', 'https://tanzil.net/docs/text_license',
        'Uthmani 1.1 (Feb 2021), marks=true&rub=true',
        '<checksum>', '<source sha256>', 'انظر DATA_SOURCES.md §14');
commit;
```

فحوص الاستيراد الإلزامية (تفشل = لا نشر):
1. `count(verses where surah_id = 2) = 286`.
2. لكل صفحة ٢..٤٩: `sum(verse_count)` متصل بلا فجوات، وأول آية في الصفحة = `pages.first_verse_key`.
3. `join` إعادة تركيب: لكل آية، `string_agg(words.text, ' ' order by position)` = `verses.text_uthmani` (بعد تطبيع المسافات).
4. مجموع آيات الدروس = ٢٨٦ بلا تكرار: `select count(distinct verse_id) from quran.lesson_verses join quran.lessons ... = 286`.
5. `checksum` مطابق للمخزَّن.

---

## 9. النسخ الاحتياطي والتوسع

- **نسخ احتياطي:** Supabase يومي (الطبقة المجانية: ٧ أيام). إضافةً إلى dump أسبوعي لجدول المحتوى في المستودع كملف مضغوط موقّع (خارج git؛ في Release).
- **التوسع لسور أخرى:** لا تغيير في المخطط — `lessons` تحمل `surah_id`، والاستيراد يعمّم على كل الصفحات.
- **التوسع لرواية أخرى:** صف جديد في `editions` + صفحاتها وآياتها ودروسها؛ تبقى بيانات المستخدم كما هي لأن التقدم مرتبط بـ `lesson_id` و`verse_id` (وإن اختلف ترقيم الآيات في رواية أخرى، يُضاف `verse_key` كمرجع ثابت).
- **التوسع للترجمات/التفسير:** جدولان منفصلان `quran.translations` و`quran.tafsirs` مرتبطان بـ `verse_id` — لا يمسّان النص.
- **الحدود المتوقعة:** ٦٢٣٦ آية × ~١٥ كلمة ≈ ١٠٠ ألف صف — صغير جدًا؛ لا حاجة لتقسيم.

---

## 10. سجل التحقق (Phase 0 — تنفيذ فعلي)

نُفِّذت الترحيلات الثلاثة (`supabase/migrations/0001..0003`) على **PostgreSQL 16.2** محليًا، ثم استُورد نص البقرة كاملًا من Tanzil، ونُفِّذت **٢٦ فحصًا** عبر `npm run db:test`. جميعها ناجحة (آخر تشغيل: ٢٠٢٦-١١-٢٩):

| الفحص | النتيجة |
|---|---|
| تطبيق الترحيلات على قاعدة فارغة | ✅ ٣ ترحيلات بلا أخطاء |
| استيراد ٢٨٦ آية / ٦١١٦ كلمة / ٩٤ درسًا | ✅ داخل معاملة واحدة مع `import_mode=on` |
| تغطية الآيات والدروس | ✅ ٢٨٦ بلا فجوة ولا تكرار، ٩٤ درسًا |
| إعادة تركيب النص (Tanzil) داخل القاعدة | ✅ ٢٨٦/٢٨٦ مطابقة حرفية |
| لا أعمدة أسطر غير مرخّصة | ✅ لا `line_number` ولا `line_from`/`line_to`/`line_count` |
| `UPDATE`/`DELETE quran.verses` خارج وضع الاستيراد | ✅ مرفوض: 42501 |
| الكتابة داخل `set local quran.import_mode='on'` | ✅ مسموحة ثم تراجع (rollback) |
| `anon` يقرأ ولا يكتب | ✅ قراءة ٢٨٦ آية و٩٤ درسًا، كتابة مرفوضة 42501 |
| إنشاء مستخدم في `auth.users` | ✅ profile + streak + الدرس الأول `available` |
| عزل RLS بحسابين | ✅ B لا يرى/يكتب صفوف A (42501) |
| `submit_attempt` بمحاولتين صحيحتين | ✅ `score=100, passed=true, xp=20, mastery=50, streak=1` |
| إعادة المحاولة نفسها | ✅ XP = ٠ (idempotent) |
| سؤال خارج نطاق الدرس | ✅ مرفوض 22023 |
| `apply_review_result(correct)` | ✅ `strength=1, interval=1, due=غدًا` |
| `v_lesson_catalog` / `v_surah_progress` / `v_due_reviews` | ✅ تعمل مع `security_invoker` وRLS |

ملاحظتان على بيئة الاختبار (لا على التصميم):
- `auth.users` و`auth.uid()` استُبدلا بنسخة اختبارية (`scripts/sql/auth_stub.sql`) لأن Supabase يوفرهما في الإنتاج.
- `gen_random_uuid()` مدمج في PostgreSQL 13+، فلم تُشترط `pgcrypto` للاختبار.

التقرير الكامل: `PHASE_0_REPORT.md`.

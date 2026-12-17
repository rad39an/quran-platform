-- 0001_quran_content.sql
-- Reference Quran content (read-only). Generated from DATABASE_SCHEMA.md §3.
-- Imported only by scripts/load-quran.ts inside a transaction that sets
-- quran.import_mode = 'on'. Any other write is rejected by triggers.

create schema if not exists quran;

-- Supabase provides these roles; create them on a bare Postgres for local tests.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end $$;

create type quran.revelation_place as enum ('makkah', 'madinah');
create type quran.lesson_half as enum ('full', 'top', 'bottom');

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

create table quran.editions (
  id               text primary key,
  name_ar          text not null,
  mushaf_id        smallint not null,
  script           text not null,
  pages_count      smallint not null check (pages_count = 604),
  source_name      text not null,
  source_url       text not null,
  source_version   text not null,
  imported_at      timestamptz not null default now(),
  checksum_sha256  text not null check (checksum_sha256 ~ '^[a-f0-9]{64}$'),
  -- sha256 of the exact downloaded Tanzil text file (provenance).
  source_sha256    text not null check (source_sha256 ~ '^[a-f0-9]{64}$'),
  license_note     text not null
);

create table quran.pages (
  edition_id      text not null references quran.editions(id) on delete restrict,
  page_number     smallint not null check (page_number between 1 and 604),
  juz_number      smallint not null check (juz_number between 1 and 30),
  first_verse_key text not null,
  last_verse_key  text not null,
  primary key (edition_id, page_number)
);

create table quran.verses (
  id             integer primary key check (id between 1 and 6236),
  surah_id       smallint not null references quran.surahs(id),
  ayah_number    smallint not null check (ayah_number > 0),
  verse_key      text not null unique,
  -- Canonical Tanzil Uthmani 1.1 text (basmala excluded from 2:1).
  text_uthmani   text not null,
  page_number    smallint not null check (page_number between 1 and 604),
  juz_number     smallint not null check (juz_number between 1 and 30),
  sajda          boolean not null default false,
  constraint verses_key_matches_numbers
    check (verse_key = surah_id::text || ':' || ayah_number::text),
  constraint verses_unique_position unique (surah_id, ayah_number),
  constraint verses_text_not_blank check (length(btrim(text_uthmani)) > 0)
);

create table quran.words (
  id           bigint generated always as identity primary key,
  verse_id     integer not null references quran.verses(id) on delete restrict,
  position     smallint not null check (position > 0),
  -- Canonical: joining words with single spaces reproduces text_uthmani.
  -- A word may hold an internal space (standalone Quranic mark or 2:181).
  text         text not null check (length(text) > 0),
  page_number  smallint not null check (page_number between 1 and 604),
  constraint words_unique_position unique (verse_id, position)
);

create table quran.reciters (
  id               smallint primary key,
  name_ar          text not null,
  name_en          text,
  style            text,
  provider         text not null,
  audio_template   text not null,
  bitrate_kbps     smallint,
  license_note     text not null
);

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
  -- No line numbers: no licensed source provides them. `half` is an
  -- approximate page grouping, not a verified line layout.
  split_policy   text not null default 'verse-range-frozen',
  is_published   boolean not null default false,
  created_at     timestamptz not null default now(),
  constraint lessons_unique_index unique (edition_id, surah_id, lesson_index),
  constraint lessons_unique_page_half unique (edition_id, page_number, half),
  constraint lessons_range_order check (from_verse_id <= to_verse_id)
);

create table quran.lesson_verses (
  lesson_id integer not null references quran.lessons(id) on delete cascade,
  verse_id  integer not null references quran.verses(id) on delete restrict,
  position  smallint not null check (position > 0),
  primary key (lesson_id, verse_id),
  constraint lesson_verses_unique_position unique (lesson_id, position)
);

create table quran.import_runs (
  id             bigint generated always as identity primary key,
  edition_id     text not null references quran.editions(id),
  source         text not null,
  source_version text not null,
  started_at     timestamptz not null default now(),
  finished_at    timestamptz,
  status         text not null check (status in ('running','succeeded','failed')),
  stats          jsonb not null default '{}'::jsonb,
  checksum       text
);

-- 3.1 Read-only enforcement -------------------------------------------------

create or replace function quran.forbid_mutation()
returns trigger
language plpgsql
as $$
begin
  if coalesce(current_setting('quran.import_mode', true), 'off') <> 'on' then
    raise exception
      'Quran content is read-only (%.% / %). Use scripts/load-quran.ts.',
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

-- 3.2 Read permissions ------------------------------------------------------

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

grant usage on schema quran to anon, authenticated;
revoke insert, update, delete, truncate on all tables in schema quran from anon, authenticated;
grant select on all tables in schema quran to anon, authenticated;

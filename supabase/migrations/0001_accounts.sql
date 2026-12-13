-- Runs and settings for signed-in players. Each player can only touch their own.

create table public.runs (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  from_title text not null check (length(from_title) between 1 and 255),
  to_title text not null check (length(to_title) between 1 and 255),
  mode text not null check (mode in ('sprint', 'zen')),
  started_at timestamptz not null,
  time_ms integer not null check (time_ms >= 0),
  outcome text not null check (outcome in ('finished', 'quit', 'time', 'clicks')),
  steps jsonb not null check (jsonb_typeof(steps) = 'array' and pg_column_size(steps) < 100000),
  created_at timestamptz not null default now()
);

create index runs_user_started on public.runs (user_id, started_at desc);

create table public.settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 50000)
);

alter table public.runs enable row level security;
alter table public.settings enable row level security;

create policy "players manage their own runs" on public.runs
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "players manage their own settings" on public.settings
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, insert, update, delete on public.runs, public.settings to authenticated;

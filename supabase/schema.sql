-- Trapp: dane użytkownika w Supabase.
-- Wklej całość w Supabase → SQL Editor → New query → Run.
-- Każdy użytkownik ma jeden wiersz z całym stanem aplikacji (projekty, loty, trasy, grupy, ustawienia).
-- Row Level Security: każdy widzi i zmienia wyłącznie swój wiersz.

create table if not exists public.user_state (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb       not null,
  updated_at timestamptz not null default now(),
  device     text
);

alter table public.user_state enable row level security;

drop policy if exists "user_state: select own" on public.user_state;
drop policy if exists "user_state: insert own" on public.user_state;
drop policy if exists "user_state: update own" on public.user_state;
drop policy if exists "user_state: delete own" on public.user_state;

create policy "user_state: select own" on public.user_state
  for select using ((select auth.uid()) = user_id);
create policy "user_state: insert own" on public.user_state
  for insert with check ((select auth.uid()) = user_id);
create policy "user_state: update own" on public.user_state
  for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "user_state: delete own" on public.user_state
  for delete using ((select auth.uid()) = user_id);

-- Kopie zapasowe: przy każdym zapisie poprzednia wersja trafia tutaj (ostatnie 30 na użytkownika).
create table if not exists public.user_state_history (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  data       jsonb not null,
  saved_at   timestamptz not null
);
create index if not exists user_state_history_user on public.user_state_history (user_id, saved_at desc);
alter table public.user_state_history enable row level security;
drop policy if exists "history: select own" on public.user_state_history;
create policy "history: select own" on public.user_state_history
  for select using ((select auth.uid()) = user_id);

create or replace function public.user_state_backup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- nie więcej niż jedna kopia na 10 minut, żeby nie zapychać bazy przy częstych zapisach
  if not exists (
    select 1 from user_state_history h
    where h.user_id = old.user_id and h.saved_at > now() - interval '10 minutes'
  ) then
    insert into user_state_history (user_id, data, saved_at) values (old.user_id, old.data, old.updated_at);
    delete from user_state_history where id in (
      select id from user_state_history where user_id = old.user_id order by saved_at desc offset 30
    );
  end if;
  return new;
end $$;

drop trigger if exists user_state_backup on public.user_state;
create trigger user_state_backup before update on public.user_state
  for each row execute function public.user_state_backup();

-- Uprawnienia: nowe projekty Supabase nie dają ich automatycznie.
-- Tylko zalogowani (authenticated) – i tak widzą wyłącznie swój wiersz dzięki RLS. Niezalogowani (anon) nie mają dostępu.
grant select, insert, update, delete on public.user_state to authenticated;
grant select on public.user_state_history to authenticated;

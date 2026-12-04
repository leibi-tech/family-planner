-- =====================================================================
-- Family-Planner – Datenbank-Update für Version 0.38 (Push-Nachrichten, E60)
-- Einmalig im Supabase «SQL Editor» einfügen und «Run» klicken.
-- Darf mehrfach ausgeführt werden.
-- =====================================================================

-- Werkzeug, mit dem die Datenbank selbst eine Internet-Adresse aufrufen kann
-- (hier: die Funktion «push», die die Meldung verschickt).
create extension if not exists pg_net with schema extensions;

-- 1) Handys, die Meldungen bekommen (Push-Adresse von Google/Firebase).
--    Sicherheitsregeln an, KEINE Regel, die etwas erlaubt: Die App geht über die
--    Funktionen unten, die Funktion «push» mit dem geheimen Server-Schlüssel.
create table if not exists public.push_devices (
  token        text primary key,
  user_id      uuid not null references auth.users(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  updated_at   timestamptz not null default now()
);
create index if not exists push_devices_user_idx on public.push_devices (user_id);
alter table public.push_devices enable row level security;
revoke all on public.push_devices from anon, authenticated;

-- 2) Was jede Person bekommen will (z.B. {"todos": false}). Fehlt etwas = eingeschaltet.
create table if not exists public.push_settings (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  settings   jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.push_settings enable row level security;
revoke all on public.push_settings from anon, authenticated;

-- 3) Adresse der Funktion «push» und ein geheimes Kennwort, damit nur die
--    Datenbank die Funktion auslösen kann. Das Kennwort entsteht hier zufällig.
create table if not exists public.push_config (
  id     int primary key default 1 check (id = 1),
  url    text not null,
  secret text not null
);
alter table public.push_config enable row level security;
revoke all on public.push_config from anon, authenticated;
insert into public.push_config (id, url, secret)
values (1, 'https://hkakelobqtbyliszrils.supabase.co/functions/v1/push',
        replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''))
on conflict (id) do nothing;

grant usage on schema public to service_role;
grant select, insert, update, delete on public.push_devices, public.push_settings to service_role;
grant select on public.push_config to service_role;

-- 4) Funktionen für die App
create or replace function public.push_register(p_household uuid, p_token text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not exists (select 1 from public.members where household_id = p_household and user_id = auth.uid()) then
    raise exception 'Kein Mitglied';
  end if;
  if p_token is null or length(p_token) < 20 or length(p_token) > 4096 then
    raise exception 'Ungültige Push-Adresse';
  end if;
  insert into public.push_devices (token, user_id, household_id, updated_at)
  values (p_token, auth.uid(), p_household, now())
  on conflict (token) do update set user_id = excluded.user_id, household_id = excluded.household_id, updated_at = now();
end $$;

create or replace function public.push_unregister(p_token text) returns void
language sql security definer set search_path = public as $$
  delete from public.push_devices where token = p_token and user_id = auth.uid();
$$;

create or replace function public.push_get_settings() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select settings from public.push_settings where user_id = auth.uid()), '{}'::jsonb);
$$;

create or replace function public.push_set_settings(p_settings jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare result jsonb;
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;
  if jsonb_typeof(p_settings) <> 'object' then raise exception 'Ungültig'; end if;
  insert into public.push_settings (user_id, settings, updated_at) values (auth.uid(), p_settings, now())
  on conflict (user_id) do update set settings = public.push_settings.settings || excluded.settings, updated_at = now()
  returning settings into result;
  return result;
end $$;

revoke all on function public.push_register(uuid, text), public.push_unregister(text),
  public.push_get_settings(), public.push_set_settings(jsonb) from public, anon;
grant execute on function public.push_register(uuid, text), public.push_unregister(text),
  public.push_get_settings(), public.push_set_settings(jsonb) to authenticated;

-- 5) Neues ToDo bzw. neue Person bei einem ToDo → Funktion «push» aufrufen.
--    Nicht bei eigenen, privaten, erledigten, gelöschten und Ämtli-ToDos.
--    Ein Fehler hier darf das Speichern des ToDos nie verhindern.
create or replace function public.push_todo_after_write() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  added jsonb;
  me    text;
  cfg   record;
begin
  begin
    if new.deleted
       or coalesce(new.data->>'private', 'false') = 'true'
       or coalesce(new.data->>'done', 'false') = 'true'
       or new.data ? 'choreId' or new.id like 'chore-%' then
      return null;
    end if;
    select m.person_id into me from public.members m
      where m.household_id = new.household_id and m.user_id = auth.uid();
    select jsonb_agg(a) into added
      from jsonb_array_elements_text(case when jsonb_typeof(new.data->'assignees') = 'array' then new.data->'assignees' else '[]'::jsonb end) a
      where a is distinct from me
        and (tg_op = 'INSERT' or old.deleted
             or jsonb_typeof(old.data->'assignees') is distinct from 'array'
             or not (old.data->'assignees') ? a);
    if added is null then return null; end if;
    select url, secret into cfg from public.push_config where id = 1;
    if not found then return null; end if;
    perform net.http_post(
      url := cfg.url,
      body := jsonb_build_object('action', 'todo', 'household', new.household_id, 'id', new.id,
                                 'title', new.data->>'title', 'due', new.data->>'due',
                                 'persons', added, 'by', me),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-fp-push', cfg.secret)
    );
  exception when others then
    raise warning 'push: %', sqlerrm;
  end;
  return null;
end $$;

drop trigger if exists push_todo_after_write on public.records;
create trigger push_todo_after_write after insert or update on public.records
  for each row when (new.store = 'todos') execute function public.push_todo_after_write();

notify pgrst, 'reload schema';

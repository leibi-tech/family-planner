-- =====================================================================
-- myFam. (Family-Planner) – Datenbank-Update für Version 0.40 (Sicherheit 21.12.2026)
-- Einladungscode länger (12 Zeichen) und nur noch Admins dürfen ihn ändern.
-- Einmalig im Supabase «SQL Editor» einfügen und «Run» klicken.
-- Darf mehrfach ausgeführt werden.
-- =====================================================================

-- 1) Niemand darf die Tabelle households mehr direkt ändern.
--    Den Code erneuern geht nur noch über new_invite_code (prüft: nur Admins).
drop policy if exists households_update on public.households;
revoke update on public.households from authenticated, anon;

-- 2) Zufälliger Code: 12 Zeichen aus 32 gut lesbaren Zeichen (ohne 0/O und 1/I)
create or replace function public.random_invite_code() returns text
language plpgsql volatile set search_path = public as $$
declare
  chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code text;
begin
  loop
    code := '';
    for i in 1..12 loop
      -- erstes Byte einer zufälligen UUID (kryptografisch sicher), 256 / 32 = gleichmässig verteilt
      code := code || substr(chars, (get_byte(uuid_send(gen_random_uuid()), 0) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.households where invite_code = code);
  end loop;
  return code;
end $$;
revoke execute on function public.random_invite_code() from public, anon, authenticated;

-- 3) Haushalt erstellen mit langem Code
create or replace function public.create_household(p_name text default 'Familie')
returns public.households
language plpgsql security definer set search_path = public as $$
declare
  h public.households;
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;
  insert into public.households (name, invite_code)
    values (coalesce(nullif(trim(p_name), ''), 'Familie'), public.random_invite_code())
    returning * into h;
  insert into public.members (household_id, user_id, role) values (h.id, auth.uid(), 'owner');
  h.invite_code := null;
  return h;
end $$;

-- 4) Neuen Code erzeugen: nur Admins
create or replace function public.new_invite_code(p_household uuid) returns text
language plpgsql security definer set search_path = public as $$
declare code text;
begin
  if not public.is_household_admin(p_household) then raise exception 'Nur für Admins'; end if;
  code := public.random_invite_code();
  update public.households set invite_code = code where id = p_household;
  return code;
end $$;

-- 5) Beitreten mit Code + Vorname: wie bisher. Neu werden Leerzeichen und Bindestriche
--    im Code ignoriert (z.B. «ABCD-EFGH-JKLM»).
create or replace function public.join_household(p_code text, p_name text)
returns public.households
language plpgsql security definer set search_path = public as $$
declare
  h public.households;
  pid text;
  c text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;
  if length(c) < 10 then raise exception 'Code oder Name falsch'; end if;
  select * into h from public.households where invite_code = c;
  if h.id is null then raise exception 'Code oder Name falsch'; end if;
  select r.id into pid from public.records r
   where r.household_id = h.id and r.store = 'persons' and not r.deleted
     and lower(trim(r.data->>'name')) = lower(trim(p_name))
   limit 1;
  if pid is null then raise exception 'Code oder Name falsch'; end if;
  if exists (select 1 from public.members m
             where m.household_id = h.id and m.person_id = pid and m.user_id <> auth.uid()) then
    raise exception 'Code oder Name falsch';
  end if;
  insert into public.members (household_id, user_id, person_id) values (h.id, auth.uid(), pid)
    on conflict (household_id, user_id) do update set person_id = excluded.person_id;
  h.invite_code := null;
  return h;
end $$;

-- 6) Bestehende kurze Codes einmalig durch lange ersetzen
--    (wer schon Mitglied ist, merkt nichts; der neue Code steht bei Admins in der App)
update public.households set invite_code = public.random_invite_code()
 where char_length(invite_code) < 10;

-- 7) Ab jetzt sind nur noch Codes mit mindestens 10 Zeichen möglich
alter table public.households drop constraint if exists households_invite_code_len;
alter table public.households add constraint households_invite_code_len check (char_length(invite_code) >= 10);

grant execute on function public.create_household(text) to authenticated;
grant execute on function public.new_invite_code(uuid) to authenticated;
grant execute on function public.join_household(text, text) to authenticated;

-- Schnittstelle sofort informieren
notify pgrst, 'reload schema';

-- Threshold · schema Supabase
-- Incolla tutto nel SQL Editor del progetto Supabase e premi "Run".
-- Si può rieseguire: non cancella i dati esistenti.

-- ---------- profili ----------
create table if not exists public.profiles (
  id         uuid primary key references auth.users on delete cascade,
  name       text not null default '',
  role       text not null default 'athlete' check (role in ('athlete','coach')),
  coach_id   uuid references public.profiles(id) on delete set null,
  invite     text unique,                 -- codice invito (solo allenatori)
  created_at timestamptz not null default now()
);

-- ---------- documenti dell'app (piano, uscite, readiness, profilo, scarpe...) ----------
create table if not exists public.docs (
  owner      uuid not null references auth.users on delete cascade,
  id         text not null,
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (owner, id)
);
create index if not exists docs_owner_idx on public.docs(owner);

-- ---------- funzioni di supporto ----------
create or replace function public.is_coach_of(a uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where id = a and coach_id = auth.uid());
$$;

create or replace function public.my_coach() returns uuid
language sql stable security definer set search_path = public as $$
  select coach_id from profiles where id = auth.uid();
$$;

create or replace function public.has_coach(a uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where id = a and coach_id is not null);
$$;

-- profilo creato in automatico alla registrazione
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles(id, name) values (new.id, coalesce(new.raw_user_meta_data->>'name', ''))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- diventare allenatore: genera il codice invito
create or replace function public.become_coach() returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  select invite into c from profiles where id = auth.uid() and role = 'coach';
  if c is not null then return c; end if;
  loop
    c := upper(substr(translate(replace(gen_random_uuid()::text, '-', ''), '01', ''), 1, 6));
    exit when length(c) = 6 and not exists(select 1 from profiles where invite = c);
  end loop;
  update profiles set role = 'coach', invite = c, coach_id = null where id = auth.uid();
  return c;
end $$;

-- l'atleta si collega a un allenatore con il codice invito
create or replace function public.join_coach(code text) returns text
language plpgsql security definer set search_path = public as $$
declare cid uuid; cname text;
begin
  select id, name into cid, cname from profiles where invite = upper(trim(code)) and role = 'coach';
  if cid is null then raise exception 'codice_non_valido'; end if;
  if cid = auth.uid() then raise exception 'codice_proprio'; end if;
  update profiles set coach_id = cid where id = auth.uid() and role = 'athlete';
  return cname;
end $$;

-- l'atleta si scollega dall'allenatore
create or replace function public.leave_coach() returns void
language sql security definer set search_path = public as $$
  update profiles set coach_id = null where id = auth.uid();
$$;

-- l'allenatore rimuove un atleta
create or replace function public.remove_athlete(a uuid) returns void
language sql security definer set search_path = public as $$
  update profiles set coach_id = null where id = a and coach_id = auth.uid();
$$;

-- ---------- sicurezza (Row Level Security) ----------
alter table public.profiles enable row level security;
alter table public.docs     enable row level security;

drop policy if exists "profilo: leggo il mio, i miei atleti, il mio allenatore" on public.profiles;
create policy "profilo: leggo il mio, i miei atleti, il mio allenatore" on public.profiles
  for select using (
    id = auth.uid() or coach_id = auth.uid()
    or id = public.my_coach()
  );

drop policy if exists "profilo: modifico il mio nome" on public.profiles;
create policy "profilo: modifico il mio nome" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());
-- ruolo, allenatore e codice si cambiano solo con le funzioni sopra
revoke update on public.profiles from authenticated, anon;
grant update (name) on public.profiles to authenticated;

drop policy if exists "docs: leggo i miei e quelli dei miei atleti" on public.docs;
create policy "docs: leggo i miei e quelli dei miei atleti" on public.docs
  for select using (owner = auth.uid() or public.is_coach_of(owner));

-- chi ha un allenatore non può cambiare sport, piano e obiettivo: li gestisce l'allenatore
drop policy if exists "docs: scrivo i miei e quelli dei miei atleti" on public.docs;
create policy "docs: scrivo i miei e quelli dei miei atleti" on public.docs
  for insert with check (
    public.is_coach_of(owner)
    or (owner = auth.uid() and (id not in ('pdef','plan','goal','sport') or not public.has_coach(auth.uid())))
  );
drop policy if exists "docs: aggiorno i miei e quelli dei miei atleti" on public.docs;
create policy "docs: aggiorno i miei e quelli dei miei atleti" on public.docs
  for update using (owner = auth.uid() or public.is_coach_of(owner))
  with check (
    public.is_coach_of(owner)
    or (owner = auth.uid() and (id not in ('pdef','plan','goal','sport') or not public.has_coach(auth.uid())))
  );
drop policy if exists "docs: cancello i miei e quelli dei miei atleti" on public.docs;
create policy "docs: cancello i miei e quelli dei miei atleti" on public.docs
  for delete using (
    public.is_coach_of(owner)
    or (owner = auth.uid() and (id not in ('pdef','plan','goal','sport') or not public.has_coach(auth.uid())))
  );

grant select, insert, update, delete on public.docs to authenticated, service_role;
grant select on public.profiles to authenticated;
grant all on public.profiles to service_role;
grant execute on function public.become_coach(), public.join_coach(text), public.leave_coach(), public.remove_athlete(uuid) to authenticated;

-- aggiornamenti in tempo reale (allenatore e atleta vedono subito le modifiche)
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; when undefined_object then null; end $$;

-- ---------- collegamento Strava (token visibili solo alla funzione "strava") ----------
create table if not exists public.strava_tokens (
  user_id       uuid primary key references auth.users on delete cascade,
  athlete_id    bigint,
  athlete_name  text,
  access_token  text not null,
  refresh_token text not null,
  expires_at    bigint not null,
  scope         text,
  updated_at    timestamptz not null default now()
);
alter table public.strava_tokens enable row level security;
revoke all on public.strava_tokens from anon, authenticated;
grant select, insert, update, delete on public.strava_tokens to service_role;

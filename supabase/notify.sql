-- Threshold · promemoria (notifiche push)
-- Incolla tutto nel SQL Editor del progetto Supabase e premi "Run" (si può rieseguire).

-- iscrizioni dei dispositivi: ognuno vede e gestisce solo le proprie
create table if not exists public.push_subs (
  endpoint   text primary key,
  user_id    uuid not null references auth.users on delete cascade,
  p256dh     text not null,
  auth       text not null,
  tz         text not null default 'Europe/Rome',
  am         text not null default '07:30',
  pm         text not null default '20:30',
  am_on      boolean not null default true,
  pm_on      boolean not null default true,
  last_am    date,
  last_pm    date,
  created_at timestamptz not null default now()
);
create index if not exists push_subs_user_idx on public.push_subs(user_id);
alter table public.push_subs enable row level security;
drop policy if exists "push: gestisco le mie iscrizioni" on public.push_subs;
create policy "push: gestisco le mie iscrizioni" on public.push_subs
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.push_subs to authenticated;
grant select, insert, update, delete on public.push_subs to service_role;

-- chiavi della funzione "notify" (nessuna regola le rende leggibili dall'app)
create table if not exists public.app_secrets (
  k text primary key,
  v jsonb not null
);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;
grant select, insert, update, delete on public.app_secrets to service_role;

-- controllo automatico ogni 15 minuti
create extension if not exists pg_cron;
create extension if not exists pg_net;
do $$ begin perform cron.unschedule('threshold-promemoria'); exception when others then null; end $$;
select cron.schedule('threshold-promemoria', '*/15 * * * *', $job$
  select net.http_post(
    url := 'https://vrmrygetmvzmwfgbftuf.supabase.co/functions/v1/notify',
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body := '{"action":"cron"}'::jsonb
  );
$job$);

-- avvisi all'allenatore quando un atleta registra una seduta
alter table public.push_subs add column if not exists done_on boolean not null default true;
create table if not exists public.push_sent (
  k  text primary key,
  at timestamptz not null default now()
);
alter table public.push_sent enable row level security;
revoke all on public.push_sent from anon, authenticated;
grant select, insert, delete on public.push_sent to service_role;

-- Threshold · collegamento Strava
-- Incolla nel SQL Editor e premi "Run" (si può rieseguire).
-- I token restano qui: nessuna regola li rende leggibili dall'app, solo la funzione "strava" li usa.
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

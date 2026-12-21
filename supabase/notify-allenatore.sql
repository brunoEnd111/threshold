-- Threshold · avvisi all'allenatore quando un atleta segna una seduta come fatta
-- Incolla nel SQL Editor del progetto Supabase e premi "Run" (si può rieseguire).
alter table public.push_subs add column if not exists done_on boolean not null default true;
create table if not exists public.push_sent (
  k  text primary key,
  at timestamptz not null default now()
);
alter table public.push_sent enable row level security;
revoke all on public.push_sent from anon, authenticated;
grant select, insert, delete on public.push_sent to service_role;

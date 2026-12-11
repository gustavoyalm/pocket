-- Parametrização · Metodologia: os "baldes" para onde todo gasto vai (ex.: Essencial 50%,
-- Estilo de vida 20%, Crescimento 30%). O usuário cria e reconfigura os campos e percentuais.
-- A soma de 100% é conferida na tela (não no banco) para permitir ajustar um balde por vez.

create table public.methodology_buckets (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 40 and name = btrim(name)),
  percent    numeric(5, 2) not null check (percent >= 0 and percent <= 100),
  color      text,
  position   int not null default 0,
  created_at timestamptz not null default now(),
  unique (id, user_id)
);

-- "Essencial" e "essencial" são o mesmo balde
create unique index methodology_buckets_user_name_key on public.methodology_buckets (user_id, lower(name));

alter table public.methodology_buckets enable row level security;

create policy "own methodology buckets" on public.methodology_buckets
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.methodology_buckets from anon;

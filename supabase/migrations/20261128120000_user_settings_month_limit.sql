-- Ajustes · Limite do mês: teto em R$ para as contas a pagar de cada mês
-- (faturas que vencem no mês + contas fora do cartão). Substitui a metodologia de baldes na tela;
-- as tabelas dos baldes ficam no banco (sem uso) para não perder dados.
-- Uma linha por usuário, criada no primeiro "Salvar limite" (upsert).

create table public.user_settings (
  user_id         uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  month_limit     numeric(14, 2) check (month_limit is null or month_limit > 0),
  limit_alert_80  boolean not null default true,
  updated_at      timestamptz not null default now()
);

alter table public.user_settings enable row level security;

create policy "own settings" on public.user_settings
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.user_settings from anon;

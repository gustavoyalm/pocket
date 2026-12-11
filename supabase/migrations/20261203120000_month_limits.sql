-- Limite do mês passa a ser por mês: cada mês tem o seu valor (ou nenhum).
-- Um mês sem linha aqui não tem limite; a tela oferece repetir o do mês anterior.
-- user_settings.month_limit fica sem uso (não é apagada para não perder dados);
-- user_settings continua guardando o aviso de 80%.

create table public.month_limits (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  month       text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  amount      numeric(14, 2) not null check (amount > 0),
  updated_at  timestamptz not null default now(),
  primary key (user_id, month)
);

alter table public.month_limits enable row level security;

create policy "own month limits" on public.month_limits
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.month_limits from anon;

-- O limite único que já existia vira o limite do mês corrente
insert into public.month_limits (user_id, month, amount)
select user_id, to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM'), month_limit
from public.user_settings
where month_limit is not null
on conflict do nothing;

comment on column public.user_settings.month_limit is 'Sem uso desde 2026-12: limites por mês em public.month_limits.';

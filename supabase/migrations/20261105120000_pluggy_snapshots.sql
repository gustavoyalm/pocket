-- Retrato bruto do que o Pluggy devolve em cada sincronização (conexão, todas as contas,
-- faturas e transações dos últimos 12 meses). Serve para entender os dados e evoluir a
-- importação; guarda só o último retrato de cada conexão. Só a Edge Function grava.

create table public.pluggy_snapshots (
  pluggy_item_id uuid primary key references public.pluggy_items (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  taken_at timestamptz not null default now(),
  payload jsonb not null
);

alter table public.pluggy_snapshots enable row level security;
create policy "pluggy_snapshots: dono lê" on public.pluggy_snapshots
  for select to authenticated
  using ((select auth.uid()) = user_id);
create index pluggy_snapshots_user_idx on public.pluggy_snapshots (user_id);
revoke all on public.pluggy_snapshots from anon, authenticated;
grant select on public.pluggy_snapshots to authenticated;

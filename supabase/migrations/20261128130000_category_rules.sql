-- Parâmetros: regras que SUGEREM a categoria das compras importadas.
--   "Se o texto do banco contém / é igual a XXXX, sugerir a categoria YYYY"
-- A regra nunca preenche import_items.category_id: só marca suggested_rule_id, e a tela de
-- Importações mostra a sugestão para o usuário aceitar (ou escolher outra).
-- Se mais de uma regra servir, vale a mais específica: "é igual a" antes de "contém",
-- e textos mais longos antes dos curtos.

create table public.category_rules (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  op          text not null check (op in ('contains', 'equals')),
  pattern     text not null check (char_length(pattern) >= 3 and pattern = upper(btrim(pattern))),
  category_id uuid not null,
  created_at  timestamptz not null default now(),
  unique (id, user_id),
  foreign key (category_id, user_id) references public.categories (id, user_id) on delete cascade
);

create index category_rules_user_idx on public.category_rules (user_id);
create index category_rules_category_idx on public.category_rules (category_id, user_id);

alter table public.category_rules enable row level security;

create policy "own category rules" on public.category_rules
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.category_rules to authenticated;

-- Regra que sugeriu a categoria do item (fica guardada depois da decisão, para medir acertos)
alter table public.import_items add column suggested_rule_id uuid;
alter table public.import_items
  add constraint import_items_suggested_rule_fk
  foreign key (suggested_rule_id, user_id) references public.category_rules (id, user_id)
  on delete set null (suggested_rule_id);
create index import_items_suggested_rule_idx on public.import_items (suggested_rule_id, user_id);

-- Ao chegar um item: procura a regra (lógica inline; ver nota sobre o schema private)
create or replace function private.suggest_import_category()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'pending' then
    new.suggested_rule_id := (
      select r.id
      from public.category_rules r
      join public.categories c on c.id = r.category_id and c.user_id = r.user_id
      where r.user_id = new.user_id
        and c.type = new.type
        and case r.op
          when 'equals' then upper(btrim(regexp_replace(new.description, '\s*\d+\s*/\s*\d+\s*$', ''))) = r.pattern
          else strpos(upper(new.description), r.pattern) > 0
        end
      order by (r.op = 'equals') desc, char_length(r.pattern) desc, r.created_at
      limit 1
    );
  end if;
  return new;
end;
$$;

create trigger import_items_suggest_category
  before insert on public.import_items
  for each row execute function private.suggest_import_category();

-- Ao criar, mudar ou excluir regras: refaz as sugestões dos itens pendentes do usuário
create or replace function private.refresh_import_suggestions()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.import_items i
  set suggested_rule_id = (
    select r.id
    from public.category_rules r
    join public.categories c on c.id = r.category_id and c.user_id = r.user_id
    where r.user_id = i.user_id
      and c.type = i.type
      and case r.op
        when 'equals' then upper(btrim(regexp_replace(i.description, '\s*\d+\s*/\s*\d+\s*$', ''))) = r.pattern
        else strpos(upper(i.description), r.pattern) > 0
      end
    order by (r.op = 'equals') desc, char_length(r.pattern) desc, r.created_at
    limit 1
  )
  where i.status = 'pending'
    and i.user_id = (select auth.uid());
  return null;
end;
$$;

create trigger category_rules_refresh_suggestions
  after insert or update or delete on public.category_rules
  for each statement execute function private.refresh_import_suggestions();

-- Itens já pendentes: sugestões calculadas quando as primeiras regras forem criadas (nada a fazer agora)

-- A revisão passa a trazer a regra sugerida
create or replace view public.import_items_review
with (security_invoker = true)
as
select
  i.id, i.user_id, i.source, i.external_id, i.status, i.card_final, i.description, i.amount, i.type, i.date,
  i.purchase_date, i.invoice_month, i.installment_number, i.installment_total, i.bank_status, i.operation, i.raw,
  i.account_id, i.category_id, i.transaction_id, i.received_at, i.decided_at, i.purchase_ref, i.note, i.tags,
  exists (
    select 1 from public.transactions t
    where t.account_id = i.account_id
      and t.amount = i.amount
      and t.type = i.type
      and abs(t.date - i.date) <= 3
      and t.id is distinct from i.transaction_id
  ) as possible_duplicate,
  i.purchased_at,
  i.suggested_rule_id
from public.import_items i;

-- Acertos por regra nos últimos 90 dias: sugeridas (itens decididos com sugestão) e aceitas
-- (aprovados com a categoria da regra)
create or replace view public.category_rule_stats
with (security_invoker = true)
as
select
  r.id as rule_id,
  count(i.id) filter (where i.status in ('approved', 'rejected'))::int as suggested,
  count(i.id) filter (where i.status = 'approved' and i.category_id = r.category_id)::int as accepted
from public.category_rules r
left join public.import_items i
  on i.suggested_rule_id = r.id and i.user_id = r.user_id and i.received_at >= now() - interval '90 days'
group by r.id;

grant select on public.category_rule_stats to authenticated;

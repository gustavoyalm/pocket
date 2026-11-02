-- Data e hora da compra também na transação: a aprovação copia o horário do item importado.
-- Nas parcelas é o horário da compra (não o da parcela).

alter table public.transactions add column purchased_at timestamptz;

create or replace function public.approve_import_items(p_ids uuid[])
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  i public.import_items;
  tx uuid;
  grp uuid;
  approved int := 0;
  clean_desc text;
begin
  for i in
    select * from public.import_items
    where id = any (p_ids) and status = 'pending' and account_id is not null and category_id is not null
    -- parcelas de uma mesma compra em sequência (a 1ª define o grupo para as seguintes)
    order by coalesce(purchase_date, date), description, installment_number nulls first
  loop
    clean_desc := btrim(regexp_replace(i.description, '\s*\d+\s*/\s*\d+\s*$', ''));
    grp := null;

    if i.installment_total is not null then
      select t.installment_group into grp
      from public.import_items o
      join public.transactions t on t.id = o.transaction_id
      where o.status = 'approved'
        and o.account_id = i.account_id
        and o.installment_total = i.installment_total
        and t.installment_group is not null
        and not exists (
          select 1 from public.transactions s
          where s.installment_group = t.installment_group and s.installment_number = i.installment_number
        )
        and (
          -- 1) mesma compra pela referência exata (data e hora da compra)
          (i.purchase_ref is not null and o.purchase_ref = i.purchase_ref)
          -- 2) sem referência: mesma loja, mesma data e valor de parcela compatível
          or (i.purchase_ref is null
              -- o banco pode mandar a 1ª parcela com o dia da compra e as outras com o dia seguinte
              and (o.purchase_date is not distinct from i.purchase_date or abs(o.purchase_date - i.purchase_date) <= 3)
              and lower(btrim(regexp_replace(o.description, '\s*\d+\s*/\s*\d+\s*$', ''))) = lower(clean_desc)
              and abs(o.amount - i.amount) <= 0.01 * i.installment_total)
        )
      order by (o.purchase_ref is not distinct from i.purchase_ref) desc, abs(o.amount - i.amount), o.decided_at
      limit 1;

      grp := coalesce(grp, gen_random_uuid());
    end if;

    insert into public.transactions (
      account_id, category_id, type, amount, date, description, invoice_month,
      installment_group, installment_number, installment_total, purchased_at
    ) values (
      i.account_id, i.category_id, i.type, i.amount, i.date,
      -- texto do banco intacto + complemento do usuário
      left(nullif(concat_ws(' | ', nullif(clean_desc, ''), nullif(btrim(i.note), '')), ''), 200),
      i.invoice_month, -- fatura do banco; null = o trigger calcula pelo cartão
      grp, i.installment_number, i.installment_total, i.purchased_at
    )
    returning id into tx;

    if cardinality(i.tags) > 0 then
      perform public.set_transaction_tags(array[tx], i.tags);
    end if;

    update public.import_items
    set status = 'approved', transaction_id = tx, decided_at = now()
    where id = i.id;

    approved := approved + 1;
  end loop;

  return approved;
end;
$$;

-- Transações já aprovadas
update public.transactions t
set purchased_at = i.purchased_at
from public.import_items i
where i.transaction_id = t.id and t.purchased_at is null and i.purchased_at is not null;

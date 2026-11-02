-- Parcelas da mesma compra têm a mesma categoria:
--   • ao escolher a categoria de uma parcela na revisão, as outras parcelas pendentes da
--     mesma compra recebem a mesma
--   • parcela nova que chega de uma compra já conhecida vem com a categoria dela
-- "Mesma compra" é a mesma regra da aprovação: mesma referência (data e hora da compra) ou,
-- sem ela, mesma loja, mesma data de compra, mesmo número de parcelas e valor compatível.

create function private.share_installment_category()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Só a escolha do usuário propaga (não as atualizações feitas por este próprio trigger)
  if pg_trigger_depth() > 1 then
    return new;
  end if;

  update public.import_items o
  set category_id = new.category_id
  where o.user_id = new.user_id
    and o.id <> new.id
    and o.status = 'pending'
    and o.installment_total = new.installment_total
    and o.category_id is distinct from new.category_id
    and (
      (new.purchase_ref is not null and o.purchase_ref = new.purchase_ref)
      or (new.purchase_ref is null and o.purchase_ref is null
          and o.purchase_date is not distinct from new.purchase_date
          and lower(btrim(regexp_replace(o.description, '\s*\d+\s*/\s*\d+\s*$', '')))
            = lower(btrim(regexp_replace(new.description, '\s*\d+\s*/\s*\d+\s*$', '')))
          and abs(o.amount - new.amount) <= 0.01 * new.installment_total)
    );
  return new;
end;
$$;

create trigger import_items_share_installment_category
  after update of category_id on public.import_items
  for each row when (new.category_id is not null and new.installment_total is not null and new.status = 'pending')
  execute function private.share_installment_category();

-- Na chegada: a parcela herda a categoria de outra parcela da mesma compra
create function private.inherit_installment_category()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  select o.category_id into new.category_id
  from public.import_items o
  where o.user_id = new.user_id
    and o.category_id is not null
    and o.installment_total = new.installment_total
    and (
      (new.purchase_ref is not null and o.purchase_ref = new.purchase_ref)
      or (new.purchase_ref is null and o.purchase_ref is null
          and o.purchase_date is not distinct from new.purchase_date
          and lower(btrim(regexp_replace(o.description, '\s*\d+\s*/\s*\d+\s*$', '')))
            = lower(btrim(regexp_replace(new.description, '\s*\d+\s*/\s*\d+\s*$', '')))
          and abs(o.amount - new.amount) <= 0.01 * new.installment_total)
    )
  order by coalesce(o.decided_at, o.received_at) desc
  limit 1;
  return new;
end;
$$;

create trigger import_items_inherit_installment_category
  before insert on public.import_items
  for each row when (new.category_id is null and new.installment_total is not null)
  execute function private.inherit_installment_category();

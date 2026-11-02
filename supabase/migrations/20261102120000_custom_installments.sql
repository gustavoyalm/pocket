-- Parcelas personalizadas: cada parcela com a sua data, valor e (no cartão) fatura.
-- Ex.: uma agora, outra em 3 meses e outra em 7 meses, com valores diferentes.
-- p_invoices: só para cartão ("YYYY-MM-01"); null = calculada pelo trigger a partir da data.
-- p_paid: null = padrão da conta (cartão: pago; demais: pendente).

create function public.create_custom_installments(
  p_account_id uuid,
  p_category_id uuid,
  p_dates date[],
  p_amounts numeric[],
  p_invoices date[] default null,
  p_paid boolean[] default null,
  p_description text default null,
  p_tags text[] default '{}',
  p_notes text default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  grp uuid := gen_random_uuid();
  total int := cardinality(p_dates);
begin
  if total not between 2 and 72 then
    raise exception 'O número de parcelas deve ficar entre 2 e 72.';
  end if;
  if cardinality(p_amounts) <> total
     or (p_invoices is not null and cardinality(p_invoices) <> total)
     or (p_paid is not null and cardinality(p_paid) <> total) then
    raise exception 'Cada parcela precisa de data e valor.';
  end if;
  if exists (select 1 from unnest(p_amounts) a where a is null or a <= 0) then
    raise exception 'Todas as parcelas precisam de um valor maior que zero.';
  end if;
  if exists (select 1 from unnest(p_dates) d where d is null) then
    raise exception 'Todas as parcelas precisam de uma data.';
  end if;

  insert into public.transactions (
    account_id, category_id, type, amount, date, description, notes, invoice_month, paid,
    installment_group, installment_number, installment_total
  )
  select p_account_id, p_category_id, 'expense', p_amounts[n], p_dates[n], p_description, p_notes,
         p_invoices[n], p_paid[n], grp, n, total
  from generate_series(1, total) as n;

  if cardinality(p_tags) > 0 then
    perform public.set_transaction_tags(
      array(select id from public.transactions where installment_group = grp),
      p_tags
    );
  end if;

  return grp;
end;
$$;

revoke execute on function public.create_custom_installments from public, anon;
grant execute on function public.create_custom_installments to authenticated;

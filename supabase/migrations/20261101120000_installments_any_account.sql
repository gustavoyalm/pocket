-- Compras parceladas em qualquer conta (carteira, conta corrente...), não só no cartão.
-- Fora do cartão não há fatura (o trigger zera invoice_month) e cada parcela
-- nasce pendente, exceto a 1ª, que pode ser marcada como paga (p_first_paid).

drop function if exists public.create_installment_purchase(uuid, uuid, numeric, integer, date, text, text[], text, date);

create function public.create_installment_purchase(
  p_account_id uuid,
  p_category_id uuid,
  p_amount numeric,
  p_installments integer,
  p_date date,
  p_description text default null,
  p_tags text[] default '{}',
  p_notes text default null,
  p_first_invoice date default null,
  p_first_paid boolean default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  grp uuid := gen_random_uuid();
  per numeric(14, 2);
  first_invoice date;
begin
  if p_installments not between 2 and 72 then
    raise exception 'O número de parcelas deve ficar entre 2 e 72.';
  end if;
  per := trunc(p_amount / p_installments, 2);
  if per <= 0 then
    raise exception 'Valor muito baixo para % parcelas.', p_installments;
  end if;

  -- 1ª parcela: data da compra; no cartão a fatura é calculada pelo trigger (ou a informada).
  -- paid null = padrão da conta (cartão: pago; demais: pendente)
  insert into public.transactions (
    account_id, category_id, type, amount, date, description, notes, invoice_month, paid,
    installment_group, installment_number, installment_total
  ) values (
    p_account_id, p_category_id, 'expense', p_amount - per * (p_installments - 1), p_date,
    p_description, p_notes, p_first_invoice, p_first_paid, grp, 1, p_installments
  )
  returning invoice_month into first_invoice;

  -- Demais: um mês depois a cada parcela (no cartão, cada uma na fatura seguinte)
  insert into public.transactions (
    account_id, category_id, type, amount, date, description, notes, invoice_month,
    installment_group, installment_number, installment_total
  )
  select p_account_id, p_category_id, 'expense', per,
         (p_date + make_interval(months => n - 1))::date,
         p_description, p_notes,
         (first_invoice + make_interval(months => n - 1))::date, grp, n, p_installments
  from generate_series(2, p_installments) as n;

  if cardinality(p_tags) > 0 then
    perform public.set_transaction_tags(
      array(select id from public.transactions where installment_group = grp),
      p_tags
    );
  end if;

  return grp;
end;
$$;

revoke execute on function public.create_installment_purchase from public, anon;
grant execute on function public.create_installment_purchase to authenticated;

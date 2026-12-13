alter table public.pluggy_items add column last_success_at timestamptz;
update public.pluggy_items set last_success_at=last_sync_at where last_error is null;

-- Same calculation as useMonthCash, without downloading six months of individual entries.
create function public.payable_history(p_end date)
returns table(period date, income numeric, payable numeric)
language sql stable security invoker set search_path = '' as $$
  with months as (
    select (p_end - n * interval '1 month')::date as m from generate_series(0,5) n
  )
  select m,
    coalesce(t.income,0),
    coalesce(t.expenses,0) + coalesce(i.total,0)
  from months
  cross join lateral (
    select sum(amount) filter(where type='income') as income,
           sum(amount) filter(where type='expense') as expenses
    from public.transactions
    where invoice_month is null and date >= m and date < m + interval '1 month'
      and user_id=auth.uid()
  ) t
  cross join lateral (
    select sum(greatest(total,0)) as total from public.card_invoices where invoice_month=m
  ) i
  order by m;
$$;
revoke execute on function public.payable_history from public, anon;
grant execute on function public.payable_history to authenticated;

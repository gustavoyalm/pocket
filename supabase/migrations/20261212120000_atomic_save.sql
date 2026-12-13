-- Keep a receipt per user so a lost HTTP response can be retried.
create table public.save_receipts (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  request_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, request_id)
);
alter table public.save_receipts enable row level security;
create policy own_receipts on public.save_receipts for insert to authenticated
  with check (user_id = auth.uid());
grant insert on public.save_receipts to authenticated;

create function public.save_purchase(p_request uuid, p_kind text, p_data jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  t public.transactions;
  a record;
  grp uuid;
  project uuid := (p_data->>'project_id')::uuid;
begin
  insert into public.save_receipts(request_id) values (p_request) on conflict do nothing;
  if not found then return; end if;

  if p_kind = 'single' then
    t := jsonb_populate_record(null::public.transactions, p_data);
    if t.id is null then
      insert into public.transactions(account_id, category_id, type, amount, date, description, notes, invoice_month, paid, project_id)
      values(t.account_id,t.category_id,t.type,t.amount,t.date,t.description,t.notes,t.invoice_month,t.paid,project)
      returning id into t.id;
    else
      update public.transactions set account_id=t.account_id, category_id=t.category_id,
        type=t.type, amount=t.amount, date=t.date, description=t.description, notes=t.notes,
        invoice_month=t.invoice_month, paid=t.paid, project_id=project
      where id=t.id and user_id=auth.uid() returning installment_group into grp;
      if not found then raise exception 'Lançamento indisponível'; end if;
      if p_data->>'projectToGroup' is null then grp := null;
      elsif grp is distinct from (p_data->>'projectToGroup')::uuid then
        raise exception 'Grupo de parcelas inválido';
      end if;
    end if;
    if p_data ? 'tags' then
      perform public.set_transaction_tags(array[t.id], array(select jsonb_array_elements_text(p_data->'tags')));
    end if;
  else
    select * into a from jsonb_to_record(p_data) as x(
      p_account_id uuid, p_category_id uuid, p_amount numeric, p_installments int, p_date date,
      p_description text, p_tags text[], p_notes text, p_first_invoice date, p_first_paid boolean,
      p_dates date[], p_amounts numeric[], p_invoices date[], p_paid boolean[]);
    if p_kind = 'regular' then
      grp := public.create_installment_purchase(a.p_account_id,a.p_category_id,a.p_amount,a.p_installments,
        a.p_date,a.p_description,a.p_tags,a.p_notes,a.p_first_invoice,a.p_first_paid);
    elsif p_kind = 'custom' then
      grp := public.create_custom_installments(a.p_account_id,a.p_category_id,a.p_dates,a.p_amounts,
        a.p_invoices,a.p_paid,a.p_description,a.p_tags,a.p_notes);
    else
      raise exception 'Tipo inválido';
    end if;
    if project is null then return; end if;
  end if;
  if grp is not null then
    update public.transactions set project_id=project where installment_group=grp and user_id=auth.uid();
    if not found then raise exception 'Parcelas indisponíveis'; end if;
  end if;
end;
$$;
revoke execute on function public.save_purchase from public, anon;
grant execute on function public.save_purchase to authenticated;

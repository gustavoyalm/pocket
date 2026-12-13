-- Run in a disposable database with auth.uid() fixed to a test user.
begin;
insert into auth.users(id) values(auth.uid());
grant usage on schema auth to authenticated;
grant select,insert,update,delete on all tables in schema public to authenticated;
set local role authenticated;
do $$
declare
  acc uuid;
  card uuid;
  income_cat uuid;
  cat uuid;
  project uuid;
  req uuid := gen_random_uuid();
  payload jsonb;
begin
  insert into public.accounts(name) values ('Conta teste') returning id into acc;
  insert into public.categories(name,type) values ('Categoria teste','expense') returning id into cat;
  insert into public.categories(name,type,parent_id) values ('Sub teste','expense',cat) returning id into cat;
  insert into public.projects(name) values ('Projeto teste') returning id into project;
  payload := jsonb_build_object('account_id',acc,'category_id',cat,'type','expense','amount',10,
    'date','2026-12-12','paid',true,'tags',array['Teste']);
  perform public.save_purchase(req,'single',payload);
  perform public.save_purchase(req,'single',payload);
  assert (select count(*)=1 from public.transactions);
  assert (select count(*)=1 from public.transaction_tags);
  begin
    perform public.save_purchase(gen_random_uuid(),'single',payload || '{"tags":1}'::jsonb);
    raise exception 'expected invalid tags';
  exception when invalid_parameter_value then null;
  end;
  assert (select count(*)=1 from public.transactions);
  payload := jsonb_build_object('p_account_id',acc,'p_category_id',cat,'p_amount',10,
    'p_date','2026-12-12','p_installments',3,'p_tags',array['Teste'],'project_id',project,
    'p_dates',array['2026-12-13','2027-01-13'],'p_amounts',array[2,8]);
  perform public.save_purchase(gen_random_uuid(),'regular',payload);
  perform public.save_purchase(gen_random_uuid(),'custom',payload);
  assert (select count(*)=5 and sum(amount)=20 from public.transactions where project_id=project);
  begin
    perform public.save_purchase(gen_random_uuid(),'custom',payload || jsonb_build_object('project_id',gen_random_uuid()));
    raise exception 'expected foreign key failure';
  exception when foreign_key_violation then null;
  end;
  assert (select count(*)=6 from public.transactions);
  assert (select sum(payable)=30 and count(*)=6 from public.payable_history('2027-02-01'));
  insert into public.accounts(name,type,closing_day,due_day)
    values ('Cartão teste','credit_card',25,5) returning id into card;
  insert into public.categories(name,type) values ('Crédito teste','income') returning id into income_cat;
  insert into public.categories(name,type,parent_id) values ('Estorno teste','income',income_cat) returning id into income_cat;
  insert into public.transactions(account_id,category_id,type,date,amount) values
    (card,cat,'expense','2026-12-25',100), (card,income_cat,'income','2026-12-26',20);
  insert into public.transfers(from_account_id,to_account_id,date,amount,invoice_month,paid)
    values(acc,card,'2027-02-02',30,'2027-02-01',true),
          (acc,card,'2027-02-04',15,'2027-02-01',false);
  assert (select count(*)=1 from public.card_invoices where invoice_month='2027-02-01'
    and total=80 and paid=30 and scheduled=15);
  assert (select sum(payable)=110 from public.payable_history('2027-02-01'));
end $$;
rollback;

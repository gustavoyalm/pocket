-- Cartões do Pluggy vinculados aos cartões do pocket.
--   • A Edge Function grava aqui cada cartão de crédito que o Pluggy devolve (nome, finais,
--     limite, fechamento e vencimento tirados das faturas). O usuário vincula a um cartão
--     do pocket ou cria um novo a partir dele.
--   • A importação procura o cartão primeiro por esse vínculo (conta do Pluggy) e só depois
--     pelo final: assim cartões virtuais ou novos finais caem no cartão certo.
-- Correções na importação:
--   • pagamento de fatura antigo vinha como "PAGAMENTO" + crédito ("Pagamento recebido"),
--     não só como "PAGAMENTO_FATURA": agora também é ignorado
--   • compras em moeda estrangeira usam o valor em reais (amountInAccountCurrency)

create table public.pluggy_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  pluggy_item_id uuid not null references public.pluggy_items (id) on delete cascade,
  pluggy_account_id text not null,
  name text,
  brand text,
  finals text[] not null default '{}',
  credit_limit numeric(14, 2),
  closing_day smallint check (closing_day between 1 and 31),
  due_day smallint check (due_day between 1 and 31),
  account_id uuid,
  updated_at timestamptz not null default now(),
  unique (user_id, pluggy_account_id),
  foreign key (account_id, user_id) references public.accounts (id, user_id) on delete set null (account_id)
);

alter table public.pluggy_cards enable row level security;
create policy "pluggy_cards: dono" on public.pluggy_cards
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create index pluggy_cards_item_idx on public.pluggy_cards (pluggy_item_id);
create index pluggy_cards_account_idx on public.pluggy_cards (account_id) where account_id is not null;
-- O app só lê e troca o vínculo; o resto vem do Pluggy (Edge Function)
revoke all on public.pluggy_cards from anon, authenticated;
grant select on public.pluggy_cards to authenticated;
grant update (account_id) on public.pluggy_cards to authenticated;

-- Ao vincular, os itens pendentes desse cartão do Pluggy que chegaram sem cartão passam a apontar para ele
create function private.link_pending_imports_to_pluggy_card()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.import_items
  set account_id = new.account_id
  where user_id = new.user_id
    and status = 'pending'
    and account_id is null
    and raw->>'accountId' = new.pluggy_account_id;
  return new;
end;
$$;

create trigger pluggy_cards_link_pending_imports
  after update of account_id on public.pluggy_cards
  for each row when (new.account_id is not null and new.account_id is distinct from old.account_id)
  execute function private.link_pending_imports_to_pluggy_card();

-- Cria o cartão no pocket com os dados do Pluggy e já vincula
create or replace function public.create_card_from_pluggy(p_pluggy_card uuid, p_import_since date)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  c public.pluggy_cards;
  v_label text;
  v_account uuid;
begin
  select * into c from public.pluggy_cards where id = p_pluggy_card and user_id = auth.uid();
  select nullif(btrim(i.label), '') into v_label from public.pluggy_items i where i.id = c.pluggy_item_id;
  if c.id is null then
    raise exception 'Cartão do Pluggy não encontrado.';
  end if;
  if c.account_id is not null then
    raise exception 'Esse cartão já está vinculado.';
  end if;

  insert into public.accounts (name, type, closing_day, due_day, credit_limit, card_finals, import_since)
  values (
    -- O nome da conexão (ex.: "Nubank"); sem ele, o do cartão no banco com o final
    coalesce(v_label, coalesce(initcap(nullif(btrim(c.name), '')), 'Cartão') || coalesce(' ' || c.finals[1], '')),
    'credit_card',
    coalesce(c.closing_day, 1),
    coalesce(c.due_day, 10),
    c.credit_limit,
    c.finals,
    date_trunc('month', coalesce(p_import_since, current_date)::timestamp)::date
  )
  returning id into v_account;

  update public.pluggy_cards set account_id = v_account where id = c.id;
  return v_account;
end;
$$;

revoke execute on function public.create_card_from_pluggy from public, anon;
grant execute on function public.create_card_from_pluggy to authenticated;

-- Núcleo da importação (mesma regra de antes, com as correções acima)
create or replace function public.ingest_import_items_for(p_user uuid, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := p_user;
  items jsonb := case when jsonb_typeof(p_items) = 'array' then p_items else jsonb_build_array(p_items) end;
  item jsonb;
  meta jsonb;
  pluggy boolean;
  inserted int := 0;
  duplicates int := 0;
  skipped int := 0;
  payments int := 0;
  errors jsonb := '[]';
  parcel text[];
  n int;
  n_total int;
  card_final_v text;
  operation_v text;
  n_rows int;
  v_account uuid;
  v_since date;
  v_closing int;
  v_due int;
  v_bank_date date;
  v_bank_purchase date;
  v_ref text;
  v_bill text;
  v_original date;
  v_date date;
  v_month date;
  v_invoice date;
  v_note text;
  v_tags text[];
begin
  if uid is null then
    raise exception 'Usuário não informado.';
  end if;
  if jsonb_array_length(items) > 1000 then
    raise exception 'Máximo de 1000 itens por envio.';
  end if;

  for item in select * from jsonb_array_elements(items) loop
    begin
      meta := coalesce(item->'creditCardMetadata', '{}');
      pluggy := item ? 'creditCardMetadata' or item ? 'descriptionRaw' or item ? 'operationType';

      operation_v := coalesce(item->>'operationType', item->>'operacao');

      -- Pagamento de fatura não é transação (no pocket ele é uma transferência).
      -- Até meados de 2026 o banco mandava como "PAGAMENTO" + crédito ("Pagamento recebido").
      if upper(coalesce(operation_v, '')) = 'PAGAMENTO_FATURA'
        or (pluggy and upper(item->>'type') = 'CREDIT'
            and (item->>'category' = 'Credit card payment' or btrim(item->>'description') ilike 'pagamento recebido'))
      then
        payments := payments + 1;
        continue;
      end if;

      if pluggy then
        n_total := nullif(meta->>'totalInstallments', '')::int;
        n := case when n_total > 1 then coalesce(nullif(meta->>'installmentNumber', '')::int, 1) else 1 end;
        if n_total <= 1 then n_total := null; end if;
        card_final_v := nullif(regexp_replace(coalesce(meta->>'cardNumber', ''), '\D', '', 'g'), '');
        v_bank_date := ((item->>'date')::timestamptz at time zone 'America/Sao_Paulo')::date;
        v_bank_purchase := ((meta->>'purchaseDate')::timestamptz at time zone 'America/Sao_Paulo')::date;
        v_ref := nullif(meta->>'purchaseDate', '');
        v_bill := meta->>'billForecastDate';
      else
        parcel := regexp_match(coalesce(item->>'parcela', ''), '^\s*(\d+)\s*/\s*(\d+)\s*$');
        n_total := case when parcel is not null and parcel[2]::int > 1 then parcel[2]::int end;
        n := case when n_total is not null then parcel[1]::int else 1 end;
        card_final_v := nullif(regexp_replace(coalesce(item->>'cartao_final', ''), '\D', '', 'g'), '');
        v_bank_date := (item->>'data')::date;
        v_bank_purchase := (item->>'data_compra')::date;
        v_ref := nullif(item->>'compra_ref', '');
        v_bill := item->>'fatura';
      end if;

      -- Data original da compra (algumas lojas mandam a data da parcela no lugar da compra)
      v_original := case
        when n > 1 and v_bank_purchase is not null and v_bank_date is not null and abs(v_bank_date - v_bank_purchase) <= 5
          then (v_bank_purchase - make_interval(months => n - 1))::date
        else coalesce(v_bank_purchase, v_bank_date)
      end;
      -- Nesse caso o horário da compra também é o da parcela: não serve para identificar a compra
      if v_original is distinct from v_bank_purchase then v_ref := null; end if;
      v_date := (v_original + make_interval(months => n - 1))::date;

      -- Cartão: pelo vínculo com a conta do Pluggy; sem ele, pelo final
      v_account := null;
      v_since := null;
      if pluggy and item->>'accountId' is not null then
        select a.id, a.import_since, a.closing_day, a.due_day into v_account, v_since, v_closing, v_due
        from public.pluggy_cards pc
        join public.accounts a on a.id = pc.account_id
        where pc.user_id = uid and pc.pluggy_account_id = item->>'accountId'
        limit 1;
      end if;
      if v_account is null then
        select a.id, a.import_since, a.closing_day, a.due_day into v_account, v_since, v_closing, v_due
        from public.accounts a
        where a.user_id = uid and a.type = 'credit_card' and card_final_v = any (a.card_finals)
        limit 1;
      end if;

      -- Fatura: a informada pelo banco; sem ela, calculada pelo cartão (mesma regra do trigger)
      v_month := date_trunc('month', v_date::timestamp)::date;
      if v_bill ~ '^\d{4}-\d{2}$' then
        v_invoice := (v_bill || '-01')::date;
      elsif v_account is not null then
        if v_date >= v_month + (least(v_closing, extract(day from (v_month + interval '1 month - 1 day'))::int) - 1) then
          v_month := (v_month + interval '1 month')::date;
        end if;
        if v_due <= v_closing then
          v_month := (v_month + interval '1 month')::date;
        end if;
        v_invoice := v_month;
      else
        v_invoice := null;
      end if;

      -- Corte: fatura anterior ao início da importação → descarta
      if coalesce(v_invoice, v_month) < coalesce(v_since, date_trunc('month', current_date::timestamp)::date) then
        skipped := skipped + 1;
        continue;
      end if;

      -- Parcelas novas de uma compra já conhecida herdam o complemento e as tags dela
      v_note := null;
      v_tags := '{}';
      if v_ref is not null then
        select o.note, o.tags into v_note, v_tags
        from public.import_items o
        where o.user_id = uid and o.purchase_ref = v_ref and (o.note is not null or cardinality(o.tags) > 0)
        order by o.received_at desc
        limit 1;
        v_tags := coalesce(v_tags, '{}');
      end if;

      insert into public.import_items (
        user_id, external_id, card_final, description, amount, type, date, purchase_date, purchase_ref, invoice_month,
        installment_number, installment_total, bank_status, operation, raw,
        account_id, note, tags
      ) values (
        uid,
        item->>'id',
        card_final_v,
        btrim(coalesce(item->>'description', item->>'descricao')),
        -- Compra em moeda estrangeira: o valor em reais
        abs(coalesce(nullif(item->>'amountInAccountCurrency', '')::numeric, (coalesce(item->>'amount', item->>'valor'))::numeric)),
        case
          when pluggy then case when upper(item->>'type') = 'CREDIT' then 'income' else 'expense' end
          when lower(item->>'tipo') in ('receita', 'credito', 'crédito', 'estorno') then 'income'
          else 'expense'
        end::public.transaction_type,
        v_date,
        v_original,
        v_ref,
        v_invoice,
        case when n_total is not null then n::smallint end,
        n_total::smallint,
        item->>'status',
        operation_v,
        item,
        v_account,
        v_note,
        v_tags
      )
      on conflict (user_id, source, external_id) do nothing;

      get diagnostics n_rows = row_count;
      if n_rows = 1 then inserted := inserted + 1; else duplicates := duplicates + 1; end if;
    exception when others then
      errors := errors || jsonb_build_object('id', item->>'id', 'erro', sqlerrm);
    end;
  end loop;

  return jsonb_build_object(
    'recebidos', jsonb_array_length(items),
    'novos', inserted,
    'repetidos', duplicates,
    'ignorados_antes_do_inicio', skipped,
    'ignorados_pagamento_fatura', payments,
    'erros', errors
  );
end;
$$;

-- A captura bruta passa a ter só cartões: tira a conta corrente que veio no primeiro teste
update public.pluggy_snapshots
set payload = jsonb_set(payload, '{accounts}', coalesce((
  select jsonb_agg(a) from jsonb_array_elements(payload->'accounts') a where a->>'type' = 'CREDIT'
), '[]'));

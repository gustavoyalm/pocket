-- Data e hora da compra no item importado (purchased_at).
-- O Pluggy manda o horário em campos diferentes conforme o tipo (date nas compras à vista
-- lançadas, transactionDateTime nas pendentes, purchaseDate nas parceladas) e as parcelas
-- futuras às vezes vêm sem horário. A Edge Function escolhe o horário certo (e herda o da
-- 1ª parcela) e manda em "purchasedAt"; itens já recebidos ganham o horário na próxima busca.

alter table public.import_items add column purchased_at timestamptz;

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
  i.purchased_at
from public.import_items i;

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
  v_new boolean;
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
        -- A 1ª parcela às vezes chega sem os dados do parcelamento; só o "1/5" na descrição
        if n_total is null then
          parcel := regexp_match(coalesce(item->>'description', ''), '(\d+)\s*/\s*(\d+)\s*$');
          if parcel is not null and parcel[2]::int between 2 and 72 and parcel[1]::int between 1 and parcel[2]::int then
            n := parcel[1]::int;
            n_total := parcel[2]::int;
          end if;
        end if;
        card_final_v := nullif(regexp_replace(coalesce(meta->>'cardNumber', ''), '\D', '', 'g'), '');
        -- Meia-noite UTC é data sem horário (o banco manda assim a data das parcelas): fica o dia como veio
        v_bank_date := case when item->>'date' ~ 'T00:00:00(\.\d+)?Z$' then left(item->>'date', 10)::date
          else ((item->>'date')::timestamptz at time zone 'America/Sao_Paulo')::date end;
        v_bank_purchase := case when meta->>'purchaseDate' ~ 'T00:00:00(\.\d+)?Z$' then left(meta->>'purchaseDate', 10)::date
          else ((meta->>'purchaseDate')::timestamptz at time zone 'America/Sao_Paulo')::date end;
        -- Sem purchaseDate (ex.: 1ª parcela), o horário real da compra vem em transactionDateTime;
        -- "date" é o dia em que o banco lançou, às vezes o dia seguinte
        if v_bank_purchase is null and meta->>'transactionDateTime' !~ 'T00:00:00(\.\d+)?Z$' then
          v_bank_purchase := ((meta->>'transactionDateTime')::timestamptz at time zone 'America/Sao_Paulo')::date;
        end if;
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
        account_id, note, tags, purchased_at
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
        v_tags,
        -- Data e hora da compra, escolhida pela Edge Function (o banco manda em campos diferentes)
        nullif(item->>'purchasedAt', '')::timestamptz
      )
      -- Item já recebido: só completa o horário, se ainda não tinha
      on conflict (user_id, source, external_id) do update
        set purchased_at = excluded.purchased_at
        where public.import_items.purchased_at is null and excluded.purchased_at is not null
      returning (xmax = 0) into v_new;

      get diagnostics n_rows = row_count;
      if n_rows = 1 and v_new then inserted := inserted + 1; else duplicates := duplicates + 1; end if;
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

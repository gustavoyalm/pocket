-- Importação direta do Pluggy (sem n8n): a Edge Function "pluggy-sync" busca as
-- transações dos cartões de cada conexão (item do MeuPluggy) e grava na caixa de
-- importação pela mesma regra de sempre. Roda pelo botão "Sincronizar agora" e a cada 6h.

-- Conexões (items) do Pluggy de cada usuário
create table public.pluggy_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item_id text not null check (item_id ~ '^[0-9a-fA-F-]{36}$'),
  label text check (char_length(label) <= 60),
  -- Situação no Pluggy (última atualização do banco, status, erro)
  bank_status text,
  bank_updated_at timestamptz,
  -- Última sincronização feita pelo pocket
  last_sync_at timestamptz,
  last_result jsonb,
  last_error text,
  created_at timestamptz not null default now(),
  unique (user_id, item_id)
);

alter table public.pluggy_items enable row level security;
create policy "pluggy_items: dono" on public.pluggy_items
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create index pluggy_items_user_idx on public.pluggy_items (user_id);
revoke all on public.pluggy_items from anon;

-- Núcleo da importação, por usuário (antes estava dentro de ingest_import_items, preso ao token do n8n).
-- Só a Edge Function (service_role) chama.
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

      -- Pagamento de fatura não é transação (no pocket ele é uma transferência)
      if upper(coalesce(operation_v, '')) = 'PAGAMENTO_FATURA' then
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

      -- Cartão pelo final
      v_account := null;
      v_since := null;
      select a.id, a.import_since, a.closing_day, a.due_day into v_account, v_since, v_closing, v_due
      from public.accounts a
      where a.user_id = uid and a.type = 'credit_card' and card_final_v = any (a.card_finals)
      limit 1;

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
        abs(coalesce(item->>'amount', item->>'valor')::numeric),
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

revoke execute on function public.ingest_import_items_for from public, anon, authenticated;
grant execute on function public.ingest_import_items_for to service_role;

-- O envio do n8n (por token) passa a usar o mesmo núcleo, até o n8n ser desligado
create or replace function public.ingest_import_items(p_token text, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
begin
  select user_id into uid
  from public.import_tokens
  where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
    and revoked_at is null;
  if uid is null then
    raise exception 'Token de importação inválido ou revogado.' using errcode = '28000';
  end if;
  update public.import_tokens set last_used_at = now()
  where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
  return public.ingest_import_items_for(uid, p_items);
end;
$$;

-- Segredo do agendamento: gerado aqui, guardado no Vault, nunca exposto.
-- O pg_cron manda no cabeçalho x-sync-secret e a função confere por aqui.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'pluggy_sync_secret')
where not exists (select 1 from vault.secrets where name = 'pluggy_sync_secret');

create or replace function public.verify_sync_secret(p_secret text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'pluggy_sync_secret' and decrypted_secret = p_secret
  );
$$;

revoke execute on function public.verify_sync_secret from public, anon, authenticated;
grant execute on function public.verify_sync_secret to service_role;

-- Agendamento: a cada 6h chama a Edge Function (URL guardada no Vault como 'pluggy_sync_url')
create extension if not exists pg_net;
create extension if not exists pg_cron;

create or replace function private.run_pluggy_sync()
returns bigint
language sql
security definer
set search_path = ''
as $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'pluggy_sync_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'pluggy_sync_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
$$;

revoke execute on function private.run_pluggy_sync from public, anon, authenticated;

select cron.schedule('pluggy-sync', '15 */6 * * *', 'select private.run_pluggy_sync()');

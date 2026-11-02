-- Credenciais do Pluggy por usuário, configuradas pela tela de Configurações.
-- O client secret fica no Vault (criptografado) e nunca volta para o navegador:
-- o app só grava (set_pluggy_credentials) e lê uma dica com os 4 últimos caracteres.
-- Quem lê o segredo é só a Edge Function (service_role), por get_pluggy_credentials_for.

create table public.pluggy_credentials (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  client_id text not null check (client_id ~ '^[0-9a-fA-F-]{36}$'),
  secret_id uuid not null, -- vault.secrets.id
  secret_hint text not null,
  updated_at timestamptz not null default now()
);

alter table public.pluggy_credentials enable row level security;
create policy "pluggy_credentials: dono lê" on public.pluggy_credentials
  for select to authenticated
  using ((select auth.uid()) = user_id);
-- Escrita só pelas funções abaixo
revoke all on public.pluggy_credentials from anon, authenticated;
grant select on public.pluggy_credentials to authenticated;

create or replace function public.set_pluggy_credentials(p_client_id text, p_client_secret text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_client text := lower(btrim(coalesce(p_client_id, '')));
  v_secret text := btrim(coalesce(p_client_secret, ''));
  v_secret_id uuid;
begin
  if uid is null then
    raise exception 'Não autenticado.' using errcode = '28000';
  end if;
  if v_client !~ '^[0-9a-f-]{36}$' then
    raise exception 'O Client ID é um código no formato xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx.';
  end if;

  select secret_id into v_secret_id from public.pluggy_credentials where user_id = uid;

  -- Secret em branco: mantém o atual (só troca o Client ID)
  if v_secret = '' then
    if v_secret_id is null then
      raise exception 'Informe o Client Secret.';
    end if;
    update public.pluggy_credentials set client_id = v_client, updated_at = now() where user_id = uid;
    return;
  end if;
  if char_length(v_secret) > 200 then
    raise exception 'Client Secret inválido.';
  end if;

  if v_secret_id is null then
    v_secret_id := vault.create_secret(v_secret, 'pluggy_client_secret_' || uid, 'Client secret do Pluggy');
  else
    perform vault.update_secret(v_secret_id, v_secret);
  end if;

  insert into public.pluggy_credentials (user_id, client_id, secret_id, secret_hint)
  values (uid, v_client, v_secret_id, right(v_secret, 4))
  on conflict (user_id) do update
    set client_id = excluded.client_id,
        secret_id = excluded.secret_id,
        secret_hint = excluded.secret_hint,
        updated_at = now();
end;
$$;

revoke execute on function public.set_pluggy_credentials from public, anon;
grant execute on function public.set_pluggy_credentials to authenticated;

create or replace function public.delete_pluggy_credentials()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret_id uuid;
begin
  delete from public.pluggy_credentials where user_id = auth.uid()
  returning secret_id into v_secret_id;
  if v_secret_id is not null then
    delete from vault.secrets where id = v_secret_id;
  end if;
end;
$$;

revoke execute on function public.delete_pluggy_credentials from public, anon;
grant execute on function public.delete_pluggy_credentials to authenticated;

-- Só a Edge Function lê o segredo
create or replace function public.get_pluggy_credentials_for(p_user uuid)
returns table (client_id text, client_secret text)
language sql
security definer
set search_path = ''
as $$
  select c.client_id, s.decrypted_secret
  from public.pluggy_credentials c
  join vault.decrypted_secrets s on s.id = c.secret_id
  where c.user_id = p_user;
$$;

revoke execute on function public.get_pluggy_credentials_for from public, anon, authenticated;
grant execute on function public.get_pluggy_credentials_for to service_role;

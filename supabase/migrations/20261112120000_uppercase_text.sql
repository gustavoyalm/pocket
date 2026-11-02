-- Padroniza descrições de transações e nomes de categorias em MAIÚSCULAS.
-- Os triggers cobrem tudo que grava no banco: o app, a aprovação da importação, o pluggy-sync
-- e o seed de categorias de usuários novos. Os casamentos de descrição (parcelas, duplicadas)
-- já comparam com lower(), então não mudam. Notas e tags ficam como estão.

create function private.upper_description()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.description = upper(new.description);
  return new;
end;
$$;

create function private.upper_name()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name = upper(new.name);
  return new;
end;
$$;

create trigger transactions_upper_description
  before insert or update of description on public.transactions
  for each row execute function private.upper_description();

create trigger transfers_upper_description
  before insert or update of description on public.transfers
  for each row execute function private.upper_description();

create trigger import_items_upper_description
  before insert or update of description on public.import_items
  for each row execute function private.upper_description();

create trigger categories_upper_name
  before insert or update of name on public.categories
  for each row execute function private.upper_name();

-- Dados existentes (o trigger faz o upper)
update public.transactions set description = description where description <> upper(description);
update public.transfers set description = description where description <> upper(description);
update public.import_items set description = description where description <> upper(description);
update public.categories set name = name where name <> upper(name);

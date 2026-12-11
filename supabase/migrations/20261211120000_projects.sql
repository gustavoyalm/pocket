-- Projetos: agrupam transações de qualquer conta/categoria (ex.: "Casamento", "Reforma da casa")
-- para depois tirar relatório. Opcional: cada transação pode estar em no máximo um projeto.
-- Excluir o projeto só limpa o campo nas transações; arquivar esconde dos seletores.

create table public.projects (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 60 and name = btrim(name)),
  description text check (description is null or char_length(description) <= 300),
  color       text,
  archived    boolean not null default false,
  created_at  timestamptz not null default now(),
  unique (id, user_id)
);

-- "Casamento" e "casamento" são o mesmo projeto
create unique index projects_user_name_key on public.projects (user_id, lower(name));

alter table public.projects enable row level security;

create policy "own projects" on public.projects
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.projects from anon;
grant select, insert, update, delete on public.projects to authenticated;

alter table public.transactions add column project_id uuid;

alter table public.transactions
  add constraint transactions_project_fk
  foreign key (project_id, user_id) references public.projects (id, user_id)
  on delete set null (project_id);

create index transactions_project_idx on public.transactions (project_id, user_id) where project_id is not null;

-- Cada gasto vai para um balde da metodologia (Parametrização › Metodologia).
-- Preenchido à mão; vazio = ainda sem balde. Excluir o balde só limpa o campo nos gastos.

alter table public.transactions add column bucket_id uuid;

alter table public.transactions
  add constraint transactions_bucket_fk
  foreign key (bucket_id, user_id) references public.methodology_buckets (id, user_id)
  on delete set null (bucket_id);

create index transactions_bucket_idx on public.transactions (bucket_id, user_id) where bucket_id is not null;

-- Corrige as categorias padrão de usuários novos: desde a migration uppercase_text os nomes são
-- gravados em maiúsculas, e a ligação das subcategorias com a categoria-pai comparava com o nome
-- original ("Moradia" ≠ "MORADIA"), então nenhuma subcategoria era criada.

create or replace function private.seed_default_categories(uid uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.categories (user_id, name, type, icon, color) values
    (uid, 'Moradia',           'expense', 'house',           '#6366f1'),
    (uid, 'Mercado',           'expense', 'shopping-cart',   '#22c55e'),
    (uid, 'Alimentação',       'expense', 'utensils',        '#f97316'),
    (uid, 'Transporte',        'expense', 'car',             '#0ea5e9'),
    (uid, 'Saúde',             'expense', 'heart-pulse',     '#ef4444'),
    (uid, 'Educação',          'expense', 'graduation-cap',  '#8b5cf6'),
    (uid, 'Lazer',             'expense', 'party-popper',    '#ec4899'),
    (uid, 'Assinaturas',       'expense', 'repeat',          '#14b8a6'),
    (uid, 'Compras',           'expense', 'shopping-bag',    '#f59e0b'),
    (uid, 'Contas e serviços', 'expense', 'receipt',         '#64748b'),
    (uid, 'Outros',            'expense', 'circle-ellipsis', '#a1a1aa'),
    (uid, 'Salário',           'income',  'briefcase',       '#22c55e'),
    (uid, 'Freelance',         'income',  'laptop',          '#0ea5e9'),
    (uid, 'Investimentos',     'income',  'trending-up',     '#8b5cf6'),
    (uid, 'Outros',            'income',  'circle-ellipsis', '#a1a1aa')
  on conflict (user_id, type, parent_id, name) do nothing;

  insert into public.categories (user_id, name, type, parent_id)
  select uid, s.name, p.type, p.id
  from (values
    ('expense', 'Moradia',           'Aluguel'),
    ('expense', 'Moradia',           'Condomínio'),
    ('expense', 'Moradia',           'Energia'),
    ('expense', 'Moradia',           'Água'),
    ('expense', 'Moradia',           'Internet'),
    ('expense', 'Moradia',           'Manutenção'),
    ('expense', 'Mercado',           'Supermercado'),
    ('expense', 'Mercado',           'Feira'),
    ('expense', 'Mercado',           'Padaria'),
    ('expense', 'Alimentação',       'Restaurantes'),
    ('expense', 'Alimentação',       'Delivery'),
    ('expense', 'Alimentação',       'Lanches e café'),
    ('expense', 'Transporte',        'Combustível'),
    ('expense', 'Transporte',        'Aplicativos'),
    ('expense', 'Transporte',        'Transporte público'),
    ('expense', 'Transporte',        'Estacionamento'),
    ('expense', 'Transporte',        'Manutenção do veículo'),
    ('expense', 'Saúde',             'Farmácia'),
    ('expense', 'Saúde',             'Consultas'),
    ('expense', 'Saúde',             'Plano de saúde'),
    ('expense', 'Saúde',             'Exames'),
    ('expense', 'Saúde',             'Academia'),
    ('expense', 'Educação',          'Cursos'),
    ('expense', 'Educação',          'Livros'),
    ('expense', 'Educação',          'Mensalidade escolar'),
    ('expense', 'Lazer',             'Viagens'),
    ('expense', 'Lazer',             'Cinema e shows'),
    ('expense', 'Lazer',             'Bares'),
    ('expense', 'Lazer',             'Hobbies'),
    ('expense', 'Assinaturas',       'Streaming'),
    ('expense', 'Assinaturas',       'Apps e software'),
    ('expense', 'Compras',           'Roupas'),
    ('expense', 'Compras',           'Eletrônicos'),
    ('expense', 'Compras',           'Casa'),
    ('expense', 'Compras',           'Presentes'),
    ('expense', 'Contas e serviços', 'Telefone'),
    ('expense', 'Contas e serviços', 'Taxas bancárias'),
    ('expense', 'Contas e serviços', 'Impostos'),
    ('expense', 'Contas e serviços', 'Seguros'),
    ('expense', 'Outros',            'Diversos'),
    ('income',  'Salário',           'Salário mensal'),
    ('income',  'Salário',           '13º salário'),
    ('income',  'Salário',           'Férias'),
    ('income',  'Salário',           'Bônus e PLR'),
    ('income',  'Freelance',         'Projetos'),
    ('income',  'Investimentos',     'Rendimentos'),
    ('income',  'Investimentos',     'Dividendos'),
    ('income',  'Outros',            'Reembolsos'),
    ('income',  'Outros',            'Presentes recebidos'),
    ('income',  'Outros',            'Diversos')
  ) as s (type, parent, name)
  join public.categories p
    on p.user_id = uid
   and p.parent_id is null
   and p.type = s.type::public.transaction_type
   and p.name = upper(s.parent)
  on conflict (user_id, type, parent_id, name) do nothing;
$$;

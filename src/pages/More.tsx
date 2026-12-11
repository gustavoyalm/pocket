import { Link, Navigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  ChartColumn,
  ChevronRight,
  CreditCard,
  Download,
  Landmark,
  ListFilter,
  Settings,
  Shapes,
  SlidersHorizontal,
  FolderKanban,
  Tag,
  ChartLine,
  Receipt,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { MGroupLabel, MList, MSegmented, fmt } from '@/components/mobile/m';
import { useAccounts } from '@/lib/accounts';
import { isCard } from '@/lib/cards';
import { useCategories } from '@/lib/categories';
import { useCategoryRules } from '@/lib/categoryRules';
import { currentMonth } from '@/lib/dates';
import { usePendingImportCount, usePluggyItems } from '@/lib/imports';
import { useMonthLimit } from '@/lib/monthLimit';
import { useIsMobile } from '@/lib/useMediaQuery';
import { supabase } from '@/lib/supabase';
import { useTags } from '@/lib/tags';
import { useProjects } from '@/lib/projects';
import { useTheme, type Theme } from '@/lib/theme';
import { cn } from '@/lib/utils';

type Item = { to: string; label: string; icon: LucideIcon; info?: string; tone?: 'accent' | 'warn' };

/** Celular: a aba "Mais", com as telas que não cabem na barra de abas, o tema e sair. */
export function More() {
  const isMobile = useIsMobile();
  if (!isMobile) return <Navigate to="/" replace />;
  return <MoreMobile />;
}

function MoreMobile() {
  const { session } = useAuth();
  const qc = useQueryClient();
  const { data: pending = 0 } = usePendingImportCount();
  const { data: accounts } = useAccounts();
  const { data: categories } = useCategories();
  const { data: tags } = useTags();
  const { data: projects } = useProjects();
  const { data: items } = usePluggyItems();
  const { data: rules } = useCategoryRules();
  const { status } = useMonthLimit(currentMonth());
  const { theme, setTheme } = useTheme();

  const active = accounts?.filter((a) => !a.archived) ?? [];
  const cards = active.filter(isCard);
  const cardDebt = cards.reduce((s, a) => s + Math.max(0, -a.balance), 0);
  const net = active.reduce((s, a) => s + a.balance, 0);
  const parents = categories?.filter((c) => !c.parent_id).length;
  // Conexão que precisa de atenção: erro na última sincronização ou o banco pedindo login de novo
  const failing = items?.find((i) => i.last_error || /LOGIN_ERROR|OUTDATED|WAITING_USER_INPUT/.test(i.bank_status ?? ''));

  const email = session?.user.email ?? '';
  const name = (session?.user.user_metadata?.name as string | undefined) ?? email.split('@')[0];

  const groups: { title: string; items: Item[] }[] = [
    {
      title: 'Movimentos',
      items: [
        { to: '/faturas', label: 'Faturas', icon: Receipt, info: cards.length ? `${cards.length} ${cards.length === 1 ? 'cartão' : 'cartões'}` : undefined },
        {
          to: '/importacoes',
          label: 'Importações',
          icon: Download,
          info: pending > 0 ? `${pending} para revisar` : undefined,
          tone: 'accent',
        },
        {
          to: '/resumo-faturas',
          label: 'Resumo de faturas',
          icon: CreditCard,
          info: cards.length ? `${cards.length} ${cards.length === 1 ? 'cartão' : 'cartões'} · ${fmt(cardDebt)}` : undefined,
        },
      ],
    },
    {
      title: 'Análise',
      items: [
        { to: '/visao-geral', label: 'Visão geral', icon: ChartLine, info: 'saldo, limite e dias' },
        { to: '/relatorios-2', label: 'Relatórios', icon: ChartColumn, info: '5 relatórios' },
      ],
    },
    {
      title: 'Cadastros',
      items: [
        {
          to: '/contas',
          label: 'Contas',
          icon: Landmark,
          info: accounts ? `${active.length} · líquido ${fmt(net)}` : undefined,
        },
        { to: '/categorias', label: 'Categorias', icon: Shapes, info: parents != null ? String(parents) : undefined },
        { to: '/tags', label: 'Tags', icon: Tag, info: tags ? String(tags.length) : undefined },
        {
          to: '/projetos',
          label: 'Projetos',
          icon: FolderKanban,
          info: projects ? String(projects.filter((p) => !p.archived).length) : undefined,
        },
      ],
    },
    {
      title: 'Ajustes',
      items: [
        {
          to: '/limite',
          label: 'Limite do mês',
          icon: SlidersHorizontal,
          info: status ? (status.ratio > 1 ? `+${Math.round((status.ratio - 1) * 100)}% acima` : `${status.freePct}% livre`) : 'definir',
        },
        {
          to: '/parametros',
          label: 'Parâmetros',
          icon: ListFilter,
          info: rules ? (rules.length ? `${rules.length} ${rules.length === 1 ? 'regra' : 'regras'}` : 'criar regras') : undefined,
        },
        {
          to: '/configuracoes',
          label: 'Configurações',
          icon: Settings,
          info: failing ? `${failing.label ?? 'Banco'} pede login` : undefined,
          tone: 'warn',
        },
      ],
    },
  ];

  const signOut = async () => {
    await supabase.auth.signOut();
    qc.clear();
  };

  return (
    <div>
      <header className="mb-4 flex items-center gap-3 px-5">
        <span className="bg-accent text-accent-foreground flex size-10 shrink-0 items-center justify-center rounded-full text-[15px] font-semibold uppercase">
          {name[0] ?? '?'}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[17px] font-semibold capitalize">{name}</h1>
          <p className="text-muted-foreground truncate text-xs">{email}</p>
        </div>
      </header>

      {groups.map((g) => (
        <section key={g.title} className="mt-2">
          <MGroupLabel>{g.title}</MGroupLabel>
          <MList variant="group">
          {g.items.map(({ to, label, icon: Icon, info, tone }) => (
            <Link key={to} to={to} className="active:bg-muted flex h-12 items-center gap-3.5 border-t pr-4 pl-5">
              <Icon className="text-muted-foreground size-[18px] shrink-0 stroke-[1.8]" />
              <span className="min-w-0 flex-1 text-[15px]">{label}</span>
              {info && (
                <span
                  className={cn(
                    'truncate text-[13px]',
                    tone === 'accent' ? 'text-primary' : tone === 'warn' ? 'text-warning' : 'text-muted-foreground',
                  )}
                >
                  {info}
                </span>
              )}
              <ChevronRight className="size-[15px] shrink-0 text-[#636366]" />
            </Link>
          ))}
          </MList>
        </section>
      ))}

      <MList variant="group" className="mt-6 flex h-14 items-center gap-3 px-5">
        <span className="flex-1 text-[15px]">Tema</span>
        <MSegmented<Theme>
          size="sm"
          value={theme}
          onChange={setTheme}
          options={[
            { value: 'dark', label: 'Escuro' },
            { value: 'light', label: 'Claro' },
            { value: 'system', label: 'Sistema' },
          ]}
        />
      </MList>
      <MList variant="group">
        <button type="button" onClick={signOut} className="text-destructive h-12 w-full px-5 text-left text-[15px]">
          Sair da conta
        </button>
      </MList>
    </div>
  );
}

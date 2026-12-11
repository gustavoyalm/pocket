import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  ChartLine,
  ChartColumn,
  ChartNoAxesCombined,
  CreditCard,
  Download,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Receipt,
  Settings,
  Shapes,
  ListFilter,
  SlidersHorizontal,
  FolderKanban,
  Tag,
  type LucideIcon,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/auth/AuthProvider';
import { usePendingImportCount } from '@/lib/imports';
import { usePrintInLight } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';
import { TransactionDialogProvider, useTransactionDialog } from './TransactionDialog';
import { Button } from './ui/button';
import { useDeepLinks, useWidgetSync } from '@/lib/widget';

type NavItem = { to: string; label: string; icon: LucideIcon };

// Navegação em grupos curtos: o rótulo do grupo orienta, o ícone pequeno ajuda a achar de relance
const nav: { label: string | null; items: NavItem[] }[] = [
  {
    label: null,
    items: [{ to: '/', label: 'Visão geral', icon: LayoutDashboard }],
  },
  {
    label: 'Movimentos',
    items: [
      { to: '/transacoes', label: 'Transações', icon: ArrowLeftRight },
      { to: '/faturas', label: 'Faturas', icon: Receipt },
      { to: '/resumo-faturas', label: 'Resumo de faturas', icon: CreditCard },
      { to: '/importacoes', label: 'Importações', icon: Download },
    ],
  },
  {
    label: 'Análise',
    items: [
      { to: '/relatorios', label: 'Relatórios', icon: ChartColumn },
      { to: '/relatorios-2', label: 'Relatórios 2.0', icon: ChartNoAxesCombined },
    ],
  },
  {
    label: 'Cadastros',
    items: [
      { to: '/contas', label: 'Contas', icon: Landmark },
      { to: '/categorias', label: 'Categorias', icon: Shapes },
      { to: '/tags', label: 'Tags', icon: Tag },
      { to: '/projetos', label: 'Projetos', icon: FolderKanban },
    ],
  },
  {
    label: 'Ajustes',
    items: [
      { to: '/limite', label: 'Limite do mês', icon: SlidersHorizontal },
      { to: '/parametros', label: 'Parâmetros', icon: ListFilter },
      { to: '/configuracoes', label: 'Configurações', icon: Settings },
    ],
  },
];

const itemClass =
  'group/nav relative flex items-center gap-2.5 rounded-[10px] px-2.5 py-[7px] text-[13px] whitespace-nowrap transition-colors [&_svg]:size-4 [&_svg]:shrink-0';

export function AppLayout() {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const { data: pendingImports = 0 } = usePendingImportCount();
  usePrintInLight();
  useWidgetSync(); // APK: widget do limite na tela inicial
  useDeepLinks(); // APK: toque no widget abre /limite
  const signOut = async () => {
    await supabase.auth.signOut();
    queryClient.clear(); // não deixa dados em cache para o próximo usuário
  };

  return (
    <TransactionDialogProvider>
      <div className="flex min-h-svh flex-col md:flex-row">
        <aside className="print:hidden bg-sidebar text-sidebar-foreground hidden h-svh w-60 shrink-0 flex-col md:sticky md:top-0 md:flex">
          <div className="px-5 py-5">
            <Logo />
          </div>
          <nav className="flex flex-1 flex-col overflow-y-auto px-3 pb-3">
            {nav.map((group, gi) => (
              <div key={gi} className="flex flex-col gap-0.5 pt-3 first:pt-0">
                {group.label && <p className="eyebrow px-2.5 pb-1">{group.label}</p>}
                {group.items.map(({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={to === '/'}
                    className={({ isActive }) =>
                      cn(
                        itemClass,
                        isActive
                          ? 'bg-primary text-primary-foreground font-semibold'
                          : 'text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-foreground',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon
                          className={cn(
                            isActive ? 'text-primary-foreground' : 'text-primary',
                          )}
                        />
                        {label}
                        {to === '/importacoes' && pendingImports > 0 && (
                          <span
                            className="bg-primary text-primary-foreground money ml-auto rounded-full group-aria-[current=page]/nav:bg-primary-foreground group-aria-[current=page]/nav:text-primary px-1.5 text-[10px] leading-4 font-semibold"
                            title={`${pendingImports} para revisar`}
                          >
                            {pendingImports}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>
          <div className="space-y-3 p-3">
            <div className="flex items-center gap-2 px-1">
              <span className="bg-primary/12 text-primary flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold uppercase">
                {session?.user.email?.[0] ?? '?'}
              </span>
              <p className="text-muted-foreground min-w-0 flex-1 truncate text-xs" title={session?.user.email}>
                {session?.user.email}
              </p>
              <Button variant="ghost" size="icon" className="size-7" title="Sair" aria-label="Sair" onClick={signOut}>
                <LogOut />
              </Button>
            </div>
            <div className="flex items-center justify-between px-1">
              <ThemeToggle />
              <p className="text-muted-foreground text-[11px]">
                <kbd className="bg-card rounded border px-1 font-mono text-[10px]">N</kbd> nova transação
              </p>
            </div>
          </div>
        </aside>
        {/* No celular sobra espaço embaixo para a barra de abas fixa (e a área de gesto do sistema) */}
        <main className="min-w-0 flex-1 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-[calc(5rem+env(safe-area-inset-bottom))] md:px-8 md:py-7 print:p-0">
          <Outlet />
        </main>
        <MobileTabBar pendingImports={pendingImports} />
      </div>
    </TransactionDialogProvider>
  );
}

// Barra de abas do celular: as telas do dia a dia, o botão de lançar no meio e "Mais" com o resto
const tabs: NavItem[] = [
  { to: '/', label: 'Visão geral', icon: ChartLine },
  { to: '/transacoes', label: 'Transações', icon: ArrowLeftRight },
  { to: '/faturas', label: 'Faturas', icon: CreditCard },
  { to: '/mais', label: 'Mais', icon: Menu },
];

const tabClass =
  'relative flex flex-1 flex-col items-center justify-center gap-[3px] text-[10px] transition-colors [&_svg]:size-5 [&_svg]:stroke-[1.8]';

function MobileTabBar({ pendingImports }: { pendingImports: number }) {
  const { openTransaction } = useTransactionDialog();
  const { pathname } = useLocation();
  // "Mais" fica aceso também nas telas que se abrem a partir dele
  const active = (to: string) =>
    to === '/' ? pathname === '/' : to === '/mais' ? !tabs.slice(0, 3).some((t) => t.to !== '/' && pathname.startsWith(t.to)) && pathname !== '/' : pathname.startsWith(to);

  const tab = ({ to, label, icon: Icon }: NavItem) => (
    <NavLink
      key={to}
      to={to}
      className={cn(tabClass, active(to) ? 'text-primary font-semibold' : 'font-medium text-[#8e8e93]')}
    >
      <Icon />
      {label}
      {to === '/mais' && pendingImports > 0 && (
        <span className="bg-primary absolute top-0 left-1/2 ml-2 size-[7px] rounded-full" aria-label={`${pendingImports} importações para revisar`} />
      )}
    </NavLink>
  );

  return (
    <nav
      aria-label="Navegação principal"
      className="bg-background/80 backdrop-blur-xl backdrop-saturate-150 fixed inset-x-0 bottom-0 z-50 grid h-[calc(4rem+env(safe-area-inset-bottom))] grid-cols-5 items-center border-t border-[var(--input)]/60 pb-[env(safe-area-inset-bottom)] md:hidden print:hidden"
    >
      {tab(tabs[0])}
      {tab(tabs[1])}
      <div className="flex justify-center">
        <button
          type="button"
          aria-label="Nova transação"
          onClick={() => openTransaction()}
          className="bg-primary text-primary-foreground shadow-primary/30 flex size-12 items-center justify-center rounded-full shadow-lg transition-transform active:scale-95 [&_svg]:size-5 [&_svg]:stroke-[2.2]"
        >
          <Plus />
        </button>
      </div>
      {tab(tabs[2])}
      {tab(tabs[3])}
    </nav>
  );
}

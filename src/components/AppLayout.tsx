import { NavLink, Outlet } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { LogOut } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/auth/AuthProvider';
import { usePendingImportCount } from '@/lib/imports';
import { usePrintInLight } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';
import { TransactionDialogProvider } from './TransactionDialog';
import { Button } from './ui/button';

const nav = [
  { to: '/', label: 'Visão geral', ready: true },
  { to: '/transacoes', label: 'Transações', ready: true },
  { to: '/faturas', label: 'Faturas', ready: true },
  { to: '/importacoes', label: 'Importações', ready: true },
  { to: '/relatorios', label: 'Relatórios', ready: true },
  { to: '/contas', label: 'Contas', ready: true },
  { to: '/categorias', label: 'Categorias', ready: true },
  { to: '/tags', label: 'Tags', ready: true },
  { to: '/configuracoes', label: 'Configurações', ready: true },
];

const itemClass = 'flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm whitespace-nowrap transition-colors';

export function AppLayout() {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const { data: pendingImports = 0 } = usePendingImportCount();
  usePrintInLight();
  const signOut = async () => {
    await supabase.auth.signOut();
    queryClient.clear(); // não deixa dados em cache para o próximo usuário
  };

  return (
    <TransactionDialogProvider>
      <div className="flex min-h-svh flex-col md:flex-row">
        <aside className="print:hidden bg-sidebar text-sidebar-foreground border-sidebar-border flex shrink-0 flex-col border-b md:sticky md:top-0 md:h-svh md:w-48 md:border-r md:border-b-0">
          <div className="flex items-center justify-between px-4 py-4">
            <Logo />
            <div className="flex items-center gap-1 md:hidden">
              <ThemeToggle />
              <Button variant="ghost" size="icon" title="Sair" aria-label="Sair" onClick={signOut}>
                <LogOut />
              </Button>
            </div>
          </div>
          <nav className="flex gap-0.5 overflow-x-auto px-2 pb-2 md:flex-1 md:flex-col md:pb-0">
            {nav.map(({ to, label, ready }) =>
              ready ? (
                <NavLink
                  key={to}
                  to={to}
                  end
                  className={({ isActive }) =>
                    cn(
                      itemClass,
                      isActive
                        ? 'bg-primary/10 text-primary font-medium'
                        : 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground',
                    )
                  }
                >
                  {label}
                  {to === '/importacoes' && pendingImports > 0 && (
                    <span
                      className="text-primary money ml-auto text-xs font-semibold"
                      title={`${pendingImports} para revisar`}
                    >
                      {pendingImports}
                    </span>
                  )}
                </NavLink>
              ) : (
                <span key={to} className={cn(itemClass, 'text-muted-foreground/50 cursor-default')} title="Em breve">
                  {label}
                </span>
              ),
            )}
          </nav>
          <div className="border-sidebar-border hidden space-y-2 border-t p-3 md:block">
            <p className="text-muted-foreground px-1 text-xs">
              <kbd className="bg-muted rounded border px-1 font-mono text-[10px]">N</kbd> nova transação
            </p>
            <div className="flex items-center justify-between gap-2">
              <ThemeToggle />
              <Button variant="ghost" size="icon" title="Sair" aria-label="Sair" onClick={signOut}>
                <LogOut />
              </Button>
            </div>
            <p className="text-muted-foreground truncate px-1 text-xs">{session?.user.email}</p>
          </div>
        </aside>
        <main className="min-w-0 flex-1 px-4 py-4 md:px-8 md:py-6 print:p-0">
          <Outlet />
        </main>
      </div>
    </TransactionDialogProvider>
  );
}

import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from '@/auth/AuthProvider';
import { isConfigured } from '@/lib/env';
import { AppLayout } from '@/components/AppLayout';
import { MobileBack } from '@/components/mobile/MobileBack';
import { Accounts } from '@/pages/Accounts';
import { Categories } from '@/pages/Categories';
import { Dashboard } from '@/pages/Dashboard';
import { Imports } from '@/pages/Imports';
import { Invoices } from '@/pages/Invoices';
import { Login } from '@/pages/Login';
import { MonthLimit } from '@/pages/MonthLimit';
import { More } from '@/pages/More';
import { NotConfigured } from '@/pages/NotConfigured';
import { Payables } from '@/pages/mobile/PayablesMobile';
import { Parameters } from '@/pages/Parameters';
import { Settings } from '@/pages/Settings';
import { Tags } from '@/pages/Tags';
import { Projects } from '@/pages/Projects';
import { ProjectDetail } from '@/pages/ProjectDetail';
import { ProjectReport } from '@/pages/ProjectReport';
import { Transactions } from '@/pages/Transactions';

// Relatórios carregam a biblioteca de gráficos: só baixa quando a tela é aberta
const Reports = lazy(() => import('@/pages/Reports'));
const ReportsHub = lazy(() => import('@/pages/ReportsHub'));
const InvoiceAnalyzer = lazy(() => import('@/pages/InvoiceAnalyzer'));
const CardsSummary = lazy(() => import('@/pages/CardsSummary'));

const lazyPage = (page: React.ReactNode) => (
  <Suspense fallback={<div className="bg-muted/50 h-96 animate-pulse rounded-lg border" />}>{page}</Suspense>
);

/** Telas ainda sem versão mobile própria: no celular ganham margem lateral e um "voltar" para Relatórios. */
const mobilePad = (page: React.ReactNode) => (
  <div className="max-md:space-y-3 max-md:px-4">
    <MobileBack to="/relatorios-2" label="Relatórios" />
    {page}
  </div>
);

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false } },
});

/** Exige login; `bare` = sem o menu do app (ex.: relatório para imprimir). */
function RequireAuth({ bare = false }: { bare?: boolean }) {
  const { session, loading } = useAuth();
  if (loading) return null;
  if (!session) return <Navigate to="/login" replace />;
  return bare ? <Outlet /> : <AppLayout />;
}

export default function App() {
  if (!isConfigured) return <NotConfigured />;

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route element={<RequireAuth bare />}>
              <Route path="projetos/:id/relatorio" element={<ProjectReport />} />
            </Route>
            <Route element={<RequireAuth />}>
              <Route index element={<Dashboard />} />
              {/* "Meu mês" virou parte da Visão geral */}
              <Route path="meu-mes" element={<Navigate to="/" replace />} />
              <Route path="visao-geral" element={<Dashboard />} />
              <Route path="relatorios-2" element={lazyPage(<ReportsHub />)} />
              <Route path="relatorios-2/fatura" element={mobilePad(lazyPage(<InvoiceAnalyzer />))} />
              <Route path="transacoes" element={<Transactions />} />
              <Route path="faturas" element={<Invoices />} />
              <Route path="resumo-faturas" element={lazyPage(<CardsSummary />)} />
              <Route path="importacoes" element={<Imports />} />
              <Route path="contas" element={<Accounts />} />
              <Route path="categorias" element={<Categories />} />
              <Route path="tags" element={<Tags />} />
              <Route path="projetos" element={<Projects />} />
              <Route path="projetos/:id" element={<ProjectDetail />} />
              <Route path="configuracoes" element={<Settings />} />
              <Route path="limite" element={<MonthLimit />} />
              <Route path="contas-a-pagar" element={<Payables />} />
              <Route path="parametros" element={<Parameters />} />
              {/* A metodologia de baldes deu lugar ao Limite do mês */}
              <Route path="parametrizacao/*" element={<Navigate to="/limite" replace />} />
              <Route path="mais" element={<More />} />
              <Route
                path="relatorios"
                element={mobilePad(
                  <Suspense fallback={<div className="bg-muted/50 h-96 animate-pulse rounded-lg border" />}>
                    <Reports />
                  </Suspense>,
                )}
              />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

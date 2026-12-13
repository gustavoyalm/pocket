import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from '@/auth/AuthProvider';
import { isConfigured } from '@/lib/env';
import { MobileBack } from '@/components/mobile/MobileBack';
import { Login } from '@/pages/Login';
import { NotConfigured } from '@/pages/NotConfigured';

// O login fica leve. Cada rota autenticada carrega seus próprios módulos.
const AppLayout = lazy(() => import('@/components/AppLayout').then((m) => ({ default: m.AppLayout })));
const Transactions = lazy(() => import('@/pages/Transactions').then((m) => ({ default: m.Transactions })));
const Projects = lazy(() => import('@/pages/Projects').then((m) => ({ default: m.Projects })));
const ProjectDetail = lazy(() => import('@/pages/ProjectDetail').then((m) => ({ default: m.ProjectDetail })));
const ProjectReport = lazy(() => import('@/pages/ProjectReport').then((m) => ({ default: m.ProjectReport })));
const Settings = lazy(() => import('@/pages/Settings').then((m) => ({ default: m.Settings })));
const Imports = lazy(() => import('@/pages/Imports').then((m) => ({ default: m.Imports })));
const Parameters = lazy(() => import('@/pages/Parameters').then((m) => ({ default: m.Parameters })));
const Categories = lazy(() => import('@/pages/Categories').then((m) => ({ default: m.Categories })));
const Tags = lazy(() => import('@/pages/Tags').then((m) => ({ default: m.Tags })));
const MonthLimit = lazy(() => import('@/pages/MonthLimit').then((m) => ({ default: m.MonthLimit })));
const Accounts = lazy(() => import('@/pages/Accounts').then((m) => ({ default: m.Accounts })));
const Invoices = lazy(() => import('@/pages/Invoices').then((m) => ({ default: m.Invoices })));
const More = lazy(() => import('@/pages/More').then((m) => ({ default: m.More })));
const Dashboard = lazy(() => import('@/pages/Dashboard').then((m) => ({ default: m.Dashboard })));
const Payables = lazy(() => import('@/pages/mobile/PayablesMobile').then((m) => ({ default: m.Payables })));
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
  return bare ? <Outlet /> : lazyPage(<AppLayout />);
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
              <Route path="projetos/:id/relatorio" element={lazyPage(<ProjectReport />)} />
            </Route>
            <Route element={<RequireAuth />}>
              <Route index element={lazyPage(<Dashboard />)} />
              {/* "Meu mês" virou parte da Visão geral */}
              <Route path="meu-mes" element={<Navigate to="/" replace />} />
              <Route path="visao-geral" element={lazyPage(<Dashboard />)} />
              <Route path="relatorios-2" element={lazyPage(<ReportsHub />)} />
              <Route path="relatorios-2/fatura" element={mobilePad(lazyPage(<InvoiceAnalyzer />))} />
              <Route path="transacoes" element={lazyPage(<Transactions />)} />
              <Route path="faturas" element={lazyPage(<Invoices />)} />
              <Route path="resumo-faturas" element={lazyPage(<CardsSummary />)} />
              <Route path="importacoes" element={lazyPage(<Imports />)} />
              <Route path="contas" element={lazyPage(<Accounts />)} />
              <Route path="categorias" element={lazyPage(<Categories />)} />
              <Route path="tags" element={lazyPage(<Tags />)} />
              <Route path="projetos" element={lazyPage(<Projects />)} />
              <Route path="projetos/:id" element={lazyPage(<ProjectDetail />)} />
              <Route path="configuracoes" element={lazyPage(<Settings />)} />
              <Route path="limite" element={lazyPage(<MonthLimit />)} />
              <Route path="contas-a-pagar" element={lazyPage(<Payables />)} />
              <Route path="parametros" element={lazyPage(<Parameters />)} />
              {/* A metodologia de baldes deu lugar ao Limite do mês */}
              <Route path="parametrizacao/*" element={<Navigate to="/limite" replace />} />
              <Route path="mais" element={lazyPage(<More />)} />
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

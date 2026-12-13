import { QueryIssue } from '@/components/QueryIssue';
import type { ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { DailySpendingCard } from '@/components/DailySpendingCard';
import { MonthHealthCard } from '@/components/MonthHealthCard';
import { PayablesDetail } from '@/components/PayablesDetail';
import { PayableSplitCard } from '@/components/PayableSplitCard';
import { useTransactionDialog } from '@/components/TransactionDialog';
import { MBar, MNote, MonthStepper, MSkeleton, fmt, monthAbbr } from '@/components/mobile/m';
import { Button } from '@/components/ui/button';
import { useAccounts } from '@/lib/accounts';
import { currentMonth, isValidMonth, shiftMonth } from '@/lib/dates';
import { useMonthCash, type MonthCash } from '@/lib/monthCash';
import { useIsMobile } from '@/lib/useMediaQuery';
import { cn, formatMoney } from '@/lib/utils';
import {
  AccountsSection,
  CategoriesSection,
  DashboardMobile,
  LimitSection,
  NextMonthsSection,
  UpcomingSection,
} from './mobile/DashboardMobile';
import { BolsoMobile } from './mobile/BolsoMobile';

export function Dashboard() {
  // Mês da tela no endereço (?mes=YYYY-MM); sem ele, o mês atual
  const [params, setParams] = useSearchParams();
  const today = currentMonth();
  const month = isValidMonth(params.get('mes')) ? params.get('mes')! : today;
  const setMonth = (m: string) => setParams(m === today ? {} : { mes: m }, { replace: true });

  const isMobile = useIsMobile();
  const { pathname } = useLocation();
  // Celular: a tela inicial é o Bolso; a visão geral antiga fica em /visao-geral (aba Mais)
  if (isMobile) return pathname === '/' ? <BolsoMobile /> : <DashboardMobile month={month} setMonth={setMonth} />;
  return <DashboardDesktop month={month} setMonth={setMonth} />;
}

/*
 * Visão geral no PC, no visual do redesenho mobile (design/novo): sem cartões, blocos de largura total
 * separados por linhas finas, títulos de 15px e números sem "R$" (fica só no destaque principal).
 * As seções que também existem no celular são as mesmas (DashboardMobile), aqui lado a lado.
 */

/** Célula da grade: padding próprio; seções do celular dentro dela perdem a borda e o padding delas. */
function Cell({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0 px-7 py-6 [&>section]:border-0 [&>section]:p-0', className)}>{children}</div>
  );
}

/** Linha da grade: colunas separadas por traço vertical; empilhadas, por traço horizontal. */
function Row({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('grid divide-y border-t xl:divide-x xl:divide-y-0', className)}>{children}</div>;
}

function DashboardDesktop({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const today = currentMonth();
  const { data: accounts } = useAccounts();
  const { openTransaction } = useTransactionDialog();
  const active = accounts?.filter((a) => !a.archived) ?? [];

  return (
    // Sai do padding do <main> para as linhas irem de ponta a ponta, como no celular
    <div className="-mx-8 -mt-7 -mb-7">
      <header className="flex items-center gap-3 px-7 pt-6 pb-4">
        <h1 className="text-[26px] leading-8 font-semibold tracking-[-0.015em]">Visão geral</h1>
        <MonthStepper month={month} onChange={(d) => setMonth(shiftMonth(month, d))} />
        {month !== today && (
          <button type="button" onClick={() => setMonth(today)} className="text-primary text-[13px]">
            voltar para hoje
          </button>
        )}
        {active.length > 0 && (
          <Button size="sm" className="ml-auto" onClick={() => openTransaction()}>
            <Plus />
            Nova transação
          </Button>
        )}
      </header>

      {accounts && active.length === 0 ? (
        <Row>
          <Cell>
            <MNote className="text-sm">
              Comece cadastrando suas contas.{' '}
              <Link to="/contas" className="text-primary">
                Ir para Contas
              </Link>
            </MNote>
          </Cell>
        </Row>
      ) : (
        <>
          <BalanceRow month={month} />

          <Row className="xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_340px]">
            <Cell className="space-y-6">
              <PayablesDetail month={month} />
              <PayableSplitCard month={month} />
            </Cell>
            <Cell>
              <CategoriesSection month={month} top={8} />
            </Cell>
            <Cell>
              <MonthHealthCard month={month} />
            </Cell>
          </Row>

          <Row>
            <Cell className="py-0 pr-0">
              <DailySpendingCard month={month} />
            </Cell>
          </Row>

          <Row className="xl:grid-cols-3">
            <Cell>
              <UpcomingSection />
            </Cell>
            <Cell>
              <NextMonthsSection />
            </Cell>
            <Cell>
              <AccountsSection />
            </Cell>
          </Row>
        </>
      )}
    </div>
  );
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/**
 * Faixa de cima: saldo do mês em destaque, receitas e contas a pagar com barra de progresso e o limite.
 * Visão de caixa: no cartão conta a fatura que vence no mês, não a data da compra.
 */
function BalanceRow({ month }: { month: string }) {
  const { data: cash, error, refetch } = useMonthCash(month);
  const prevMonth = shiftMonth(month, -1);
  const { data: prev } = useMonthCash(prevMonth);
  const closed = month < currentMonth();

  if (error) return <QueryIssue retry={() => refetch()}>Falha ao atualizar o saldo.</QueryIssue>;
  if (!cash)
    return (
      <Row className="xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Cell key={i}>
            <MSkeleton className="h-[104px]" />
          </Cell>
        ))}
      </Row>
    );

  const balance = cash.income - cash.payable;
  const prevBalance = prev ? prev.income - prev.payable : null;
  const receivedPct = cash.income > 0 ? cash.incomeReceived / cash.income : 0;
  const paidPct = cash.payable > 0 ? cash.paid / cash.payable : 0;

  return (
    <Row className="xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)]">
      <Cell>
        <p
          className="text-muted-foreground text-xs"
          title="Receitas do mês − contas a pagar do mês. No cartão conta a fatura que vence no mês (não a data da compra). Inclui o que ainda está pendente."
        >
          {closed ? 'Saldo do mês' : 'Saldo previsto do mês'}
        </p>
        <p
          className={cn(
            'money mt-1 text-[34px] leading-10 font-semibold tracking-[-0.02em]',
            balance > 0 ? 'text-success' : balance < 0 && 'text-destructive',
          )}
        >
          {formatMoney(balance)}
        </p>
        <MNote className="mt-1">
          {cash.income > 0 && `${pct(balance / cash.income)} das receitas`}
          {cash.income > 0 && prevBalance !== null && ' · '}
          {prevBalance !== null && `${monthAbbr(prevMonth)} fechou em ${formatMoney(prevBalance)}`}
        </MNote>
      </Cell>
      <Cell>
        <Link className="block" to={'/transacoes?tipo=income&mes=' + month}>
          <IncomeStat cash={cash} pct={receivedPct} />
        </Link>
      </Cell>
      <Cell>
        <PayableStat cash={cash} pct={paidPct} month={month} />
      </Cell>
      <Cell>
        <LimitSection month={month} />
      </Cell>
    </Row>
  );
}

function IncomeStat({ cash, pct: p }: { cash: MonthCash; pct: number }) {
  const breakdown = cash.incomes
    .map((t) => `${ddmm(t.date)} ${t.description || 'Receita'}: ${formatMoney(t.amount)} · ${t.paid ? 'recebida' : 'a receber'}`)
    .join('\n');
  return (
    <div title={breakdown ? `Receitas do mês:\n${breakdown}` : 'Nenhuma receita lançada no mês.'}>
      <div className="text-muted-foreground flex items-baseline justify-between text-xs">
        <span>Receitas</span>
        <span>{pct(p)}</span>
      </div>
      <p className="money mt-1 text-[22px] leading-7 font-semibold">{fmt(cash.income)}</p>
      <MBar value={p} color="var(--success)" className="mt-3" />
      <MNote className="mt-2">
        recebido {fmt(cash.incomeReceived)} · falta {fmt(cash.income - cash.incomeReceived)}
      </MNote>
    </div>
  );
}

function PayableStat({ cash, pct: p, month }: { cash: MonthCash; pct: number; month: string }) {
  const breakdown = cash.items
    .map(
      (i) =>
        `${i.label}${i.due ? ` (vence ${ddmm(i.due)})` : ''}: ${formatMoney(i.total)}` +
        (i.paid >= i.total - 0.004 ? ' · paga' : i.paid > 0 ? ` · falta ${formatMoney(i.total - i.paid)}` : ' · em aberto'),
    )
    .join('\n');
  return (
    <Link
      to={month === currentMonth() ? '/contas-a-pagar' : `/contas-a-pagar?mes=${month}`}
      title={breakdown ? `De onde vem:\n${breakdown}` : undefined}
      className="group block"
    >
      <div className="text-muted-foreground flex items-baseline justify-between text-xs">
        <span>Contas a pagar</span>
        <span>{pct(p)}</span>
      </div>
      <p className="money mt-1 text-[22px] leading-7 font-semibold">{fmt(cash.payable)}</p>
      <MBar value={p} className="mt-3" />
      <MNote className="mt-2">
        pago {fmt(cash.paid)} · em aberto {fmt(cash.open)}{' '}
        <span className="text-primary group-hover:underline">· ver ›</span>
      </MNote>
    </Link>
  );
}

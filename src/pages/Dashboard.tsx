import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { PayableWidget } from '@/components/PayableWidget';
import { TopCategoriesWidget } from '@/components/TopCategoriesWidget';
import { UpcomingWidget } from '@/components/UpcomingWidget';
import { useTransactionDialog } from '@/components/TransactionDialog';
import { TransactionTable } from '@/components/TransactionTable';
import { Button } from '@/components/ui/button';
import { Table, Td, Th, THead, Tr } from '@/components/ui/table';
import { useAccounts } from '@/lib/accounts';
import { isCard } from '@/lib/cards';
import { currentMonth, formatMonth } from '@/lib/dates';
import { useForecast } from '@/lib/forecast';
import { summarize, useTransactions } from '@/lib/transactions';
import { cn, formatMoney } from '@/lib/utils';

export function Dashboard() {
  const month = currentMonth();
  const { data: accounts } = useAccounts();
  const { data: transactions } = useTransactions(month);
  const { openTransaction } = useTransactionDialog();
  // Mesmo horizonte dos cards de contas a pagar: as consultas são compartilhadas
  const { data: forecast } = useForecast(6);

  const active = accounts?.filter((a) => !a.archived) ?? [];
  const banks = active.filter((a) => !isCard(a));
  const cards = active.filter(isCard);
  const bankIds = new Set(banks.map((a) => a.id));
  const { income, expense, net, pendingIncome, pendingExpense } = summarize(transactions);
  const recent = transactions?.slice(0, 12) ?? [];

  // Saldo só do que é dinheiro em conta; o cartão é dívida e fica no card dele
  const balance = banks.reduce((sum, a) => sum + a.balance, 0);
  // Fim do mês: saldo − contas a pagar do mês (com a fatura que vence nele e atrasadas) + receitas pendentes do mês
  const incoming = (transactions ?? [])
    .filter((t) => t.type === 'income' && !t.paid && bankIds.has(t.account_id))
    .reduce((sum, t) => sum + t.amount, 0);
  const monthEnd = forecast ? balance - (forecast.months[0]?.payable ?? 0) + incoming : null;

  // Próxima fatura: a de vencimento mais próximo ainda em aberto (somando cartões que vencem no mesmo mês)
  const invoices = forecast?.events.filter((e) => e.key.startsWith('inv-')) ?? [];
  const nextDue = invoices[0]?.date;
  const nextInvoice = invoices
    .filter((e) => nextDue && e.date.slice(0, 7) === nextDue.slice(0, 7))
    .reduce((sum, e) => sum - e.amount, 0);
  const debt = -cards.reduce((sum, a) => sum + a.balance, 0);

  const tone = (v: number) => (v < 0 ? 'text-destructive' : v > 0 ? 'text-success' : '');
  // `note`: linha pequena embaixo do valor (previsto / pendentes)
  const stats = [
    {
      label: 'Saldo em conta',
      value: balance,
      className: balance < 0 ? 'text-destructive' : '',
      note:
        monthEnd !== null && Math.abs(monthEnd - balance) > 0.004 ? (
          <span className={cn(monthEnd < 0 && 'text-destructive')}>fim do mês {formatMoney(monthEnd)}</span>
        ) : null,
      title: 'Soma das contas de banco (sem cartões). Fim do mês: saldo − contas a pagar do mês (inclui a fatura que vence no mês e atrasadas) + receitas pendentes do mês.',
    },
    ...(cards.length > 0
      ? [
          {
            label: nextDue ? `Fatura · vence ${nextDue.slice(8, 10)}/${nextDue.slice(5, 7)}` : 'Fatura do cartão',
            value: nextInvoice,
            className: '',
            note: debt > 0.004 ? `dívida total ${formatMoney(debt)}` : null,
            title: 'Próxima fatura em aberto. Dívida total: tudo já lançado nos cartões, incluindo parcelas futuras.',
          },
        ]
      : []),
    {
      label: 'Receitas do mês',
      value: income,
      className: 'text-success',
      note: pendingIncome > 0 ? `${formatMoney(pendingIncome)} a receber` : null,
    },
    {
      label: 'Despesas do mês',
      value: expense,
      className: 'text-destructive',
      note: pendingExpense > 0 ? `${formatMoney(pendingExpense)} a pagar` : null,
    },
    { label: 'Resultado do mês', value: net, className: tone(net), note: null },
  ] as { label: string; value: number; className: string; note: React.ReactNode; title?: string }[];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Visão geral"
        actions={
          active.length > 0 && (
            <Button size="sm" onClick={() => openTransaction()}>
              <Plus />
              Nova transação
            </Button>
          )
        }
      >
        <span className="text-muted-foreground text-sm">{formatMonth(month)}</span>
      </PageHeader>

      {/* gap-px sobre fundo de borda: divisórias entre as células com qualquer quantidade de colunas */}
      <div
        className={cn(
          'bg-border grid grid-cols-2 gap-px overflow-hidden rounded-lg border',
          stats.length === 5 ? 'lg:grid-cols-5' : 'lg:grid-cols-4',
        )}
      >
        {stats.map(({ label, value, className, note, title }, i) => (
          <div
            key={label}
            title={title}
            className={cn('bg-card px-4 py-3', stats.length % 2 === 1 && i === stats.length - 1 && 'col-span-2 lg:col-span-1')}
          >
            <p className="text-muted-foreground text-xs">{label}</p>
            <p className={cn('money mt-0.5 text-lg font-semibold', className)}>{formatMoney(value)}</p>
            <p className="money text-muted-foreground h-4 text-[11px]">{note}</p>
          </div>
        ))}
      </div>

      {active.length > 0 && (
        <div className="grid gap-4 md:grid-cols-[340px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)_360px]">
          <PayableWidget />
          <TopCategoriesWidget />
          <div className="min-w-0 md:col-span-2 xl:col-span-1">
            <UpcomingWidget />
          </div>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <section className="min-w-0 space-y-2">
          <SectionTitle title="Últimas transações" link={recent.length > 0 ? '/transacoes' : undefined} />
          {recent.length > 0 ? (
            <TransactionTable transactions={recent} onSelect={openTransaction} compact />
          ) : (
            <Empty>
              {accounts && active.length === 0 ? (
                <>
                  Comece cadastrando suas contas.{' '}
                  <Link to="/contas" className="text-foreground font-medium underline-offset-4 hover:underline">
                    Ir para Contas
                  </Link>
                </>
              ) : (
                'Nenhuma transação este mês.'
              )}
            </Empty>
          )}
        </section>

        <div className="min-w-0 space-y-4">
          <section className="min-w-0 space-y-2">
            <SectionTitle title="Contas" link="/contas" />
            {active.length > 0 ? (
              <Table>
                <THead>
                  <tr>
                    <Th>Conta</Th>
                    <Th className="text-right">Saldo</Th>
                  </tr>
                </THead>
                <tbody>
                  {active.map((a) => (
                    <Tr key={a.id}>
                      <Td className="w-full max-w-0">
                        <span className="flex items-center gap-2">
                          <span
                            className="size-2 shrink-0 rounded-full"
                            style={{ backgroundColor: a.color ?? '#71717a' }}
                          />
                          <span className="truncate">{a.name}</span>
                        </span>
                      </Td>
                      <Td className={cn('money text-right', a.balance < 0 && 'text-destructive')}>
                        {formatMoney(a.balance)}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <Empty>Nenhuma conta cadastrada.</Empty>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function SectionTitle({ title, link }: { title: string; link?: string }) {
  return (
    <div className="flex h-6 items-center justify-between">
      <h2 className="text-sm font-medium">{title}</h2>
      {link && (
        <Link
          to={link}
          className="text-muted-foreground hover:text-foreground text-xs underline-offset-4 hover:underline"
        >
          Ver todas
        </Link>
      )}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-muted-foreground rounded-lg border border-dashed px-4 py-10 text-center text-sm">
      {children}
    </div>
  );
}

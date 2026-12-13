import { useMemo, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Printer } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Change, formatPercent } from '@/components/reports/shared';
import { CategoryMark } from '@/components/CategoryMark';
import { useTransactionDialog } from '@/components/TransactionDialog';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { useAccounts } from '@/lib/accounts';
import {
  formatInvoice,
  invoiceDates,
  invoiceFor,
  invoiceStatus,
  isCard,
  statusLabel,
  useInvoices,
  type Invoice,
} from '@/lib/cards';
import { useCategories, useCategoryLookup } from '@/lib/categories';
import { formatMonth, shiftMonth, todayISO } from '@/lib/dates';
import { addDays } from '@/lib/forecast';
import { analyzeInvoice, weekdayShort, type InvoiceAnalysis } from '@/lib/invoiceAnalysis';
import { change, formatCompact } from '@/lib/reports';
import { useInvoiceTransactions, type Transaction } from '@/lib/transactions';
import { cn, formatMoney } from '@/lib/utils';

const BAR = 'var(--chart-expense)';
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const bands = [
  { label: 'Até R$ 50', max: 50 },
  { label: 'R$ 50 – 200', max: 200 },
  { label: 'R$ 200 – 500', max: 500 },
  { label: 'Acima de R$ 500', max: Infinity },
];

export default function InvoiceAnalyzer() {
  const { data: accounts, isLoading: loadingAccounts } = useAccounts();
  const cards = accounts?.filter((a) => isCard(a) && !a.archived) ?? [];
  const [params, setParams] = useSearchParams();
  const card = cards.find((c) => c.id === params.get('cartao')) ?? cards[0];
  const { data: invoices } = useInvoices(card?.id);
  const { data: categories } = useCategories();
  const today = todayISO();

  const list = useMemo(() => (invoices ?? []).filter((i) => i.count > 0), [invoices]);
  // Padrão: a última fatura já fechada (é a que faz sentido analisar); senão a mais recente
  const openMonth = card ? invoiceFor(today, card) : '';
  const defaultMonth = [...list].reverse().find((i) => i.month < openMonth)?.month ?? list.at(-1)?.month;
  const month = params.get('fatura') ?? defaultMonth;
  const index = list.findIndex((i) => i.month === month);
  const selected: Invoice | undefined =
    list[index] ?? (card && month ? { month, ...invoiceDates(month, card), total: 0, paid: 0, scheduled: 0, count: 0 } : undefined);
  const prevMonth = month ? shiftMonth(month, -1) : undefined;

  const current = useInvoiceTransactions(card?.id, month);
  const previous = useInvoiceTransactions(card?.id, prevMonth);

  const analysis = useMemo(() => {
    if (!card || !month || !current.data || !categories) return null;
    const periodStart = invoiceDates(shiftMonth(month, -1), card).closing;
    const periodEnd = addDays(invoiceDates(month, card).closing, -1);
    return {
      periodStart,
      periodEnd,
      ...analyzeInvoice({ transactions: current.data, previous: previous.data ?? null, categories, periodStart, periodEnd }),
    };
  }, [card, month, current.data, previous.data, categories]);

  // Média das 3 faturas anteriores (do resumo das faturas)
  const before = index > 0 ? list.slice(Math.max(0, index - 3), index) : [];
  const avg3 = before.length ? before.reduce((s, i) => s + i.total, 0) / before.length : null;

  const select = (next: { cartao?: string; fatura?: string }) =>
    setParams({ cartao: next.cartao ?? card?.id ?? '', ...(next.fatura ? { fatura: next.fatura } : {}) }, { replace: true });

  const status = selected ? invoiceStatus(selected, today) : null;

  return (
    <div className="space-y-4">
      {/* Barra de controles (some na impressão) */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 print:hidden">
        <nav className="flex items-center gap-1.5 text-sm">
          <Link to="/relatorios-2" className="text-muted-foreground hover:text-foreground">
            Relatórios 2.0
          </Link>
          <ChevronRight className="text-muted-foreground size-3.5" />
          <span className="font-semibold tracking-tight">Analisador de fatura</span>
        </nav>
        {cards.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <div className="w-44">
              <Select aria-label="Cartão" className="h-8 text-xs" value={card?.id ?? ''} onChange={(e) => select({ cartao: e.target.value })}>
                {cards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex items-center">
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                aria-label="Fatura anterior"
                disabled={index <= 0}
                onClick={() => select({ fatura: list[index - 1].month })}
              >
                <ChevronLeft />
              </Button>
              <div className="w-36">
                <Select aria-label="Fatura" className="h-8 text-xs" value={month ?? ''} onChange={(e) => select({ fatura: e.target.value })}>
                  {[...list].reverse().map((i) => (
                    <option key={i.month} value={i.month}>
                      {formatInvoice(i.month)} · {formatMoney(i.total)}
                    </option>
                  ))}
                </Select>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                aria-label="Próxima fatura"
                disabled={index < 0 || index >= list.length - 1}
                onClick={() => select({ fatura: list[index + 1].month })}
              >
                <ChevronRight />
              </Button>
            </div>
            <Button size="sm" variant="outline" onClick={() => window.print()} disabled={!analysis}>
              <Printer />
              Imprimir
            </Button>
          </div>
        )}
      </div>

      {loadingAccounts ? (
        <div className="bg-muted/50 h-96 animate-pulse rounded-lg border" />
      ) : !card ? (
        <Empty>
          Nenhum cartão cadastrado.{' '}
          <Link to="/contas" className="text-foreground font-medium underline-offset-4 hover:underline">
            Ir para Contas
          </Link>
        </Empty>
      ) : current.error ? (
        <p className="text-destructive text-sm">Erro ao carregar: {current.error.message}</p>
      ) : !analysis || !selected || !month ? (
        list.length === 0 && invoices ? (
          <Empty>Este cartão ainda não tem faturas com lançamentos.</Empty>
        ) : (
          <div className="bg-muted/50 h-96 animate-pulse rounded-lg border" />
        )
      ) : (
        <Report
          a={analysis}
          cardName={card.name}
          cardColor={card.color}
          invoice={selected}
          status={status ? statusLabel[status] : ''}
          avg3={avg3}
          avgCount={before.length}
          transactions={current.data ?? []}
          loadingPrevious={previous.isLoading}
        />
      )}
    </div>
  );
}

function Report({
  a,
  cardName,
  cardColor,
  invoice,
  status,
  avg3,
  avgCount,
  transactions,
  loadingPrevious,
}: {
  a: InvoiceAnalysis & { periodStart: string; periodEnd: string };
  cardName: string;
  cardColor: string | null;
  invoice: Invoice;
  status: string;
  avg3: number | null;
  avgCount: number;
  transactions: Transaction[];
  loadingPrevious: boolean;
}) {
  const { openTransaction } = useTransactionDialog();
  const lookup = useCategoryLookup();
  const fresh = transactions.filter((t) => t.type === 'expense' && (!t.installment_number || t.installment_number === 1));
  const bandRows = bands.map((b, i) => {
    const min = i === 0 ? 0 : bands[i - 1].max;
    const l = fresh.filter((t) => t.amount > min && t.amount <= b.max);
    return { label: b.label, count: l.length, total: l.reduce((s, t) => s + t.amount, 0) };
  });

  const kpis: { label: string; value: string; note?: ReactNode; className?: string }[] = [
    {
      label: 'Total da fatura',
      value: formatMoney(a.total),
      note:
        a.previousTotal !== null && a.previousTotal > 0 ? (
          <>
            <Change value={change(a.total, a.previousTotal)} goodWhenUp={false} /> vs anterior ({formatMoney(a.previousTotal)})
          </>
        ) : loadingPrevious ? '…' : 'sem fatura anterior',
    },
    {
      label: 'Média das anteriores',
      value: avg3 !== null ? formatMoney(avg3) : '—',
      note:
        avg3 !== null ? (
          <>
            <Change value={change(a.total, avg3)} goodWhenUp={false} /> vs {avgCount} {avgCount === 1 ? 'fatura' : 'faturas'}
          </>
        ) : null,
    },
    {
      label: 'Compras novas',
      value: formatMoney(a.newPurchases),
      note: `${a.newCount} ${a.newCount === 1 ? 'compra' : 'compras'} · ticket médio ${formatMoney(a.avgTicket)}`,
    },
    {
      label: 'Parcelas de compras antigas',
      value: formatMoney(a.oldInstallments),
      note: a.expenses > 0 ? `${a.oldInstallmentCount} parcelas · ${formatPercent(a.oldInstallments / a.expenses)} da fatura` : null,
    },
    {
      label: 'Comprometido em faturas futuras',
      value: formatMoney(a.futureCommitted),
      note: 'parcelas que ainda faltam',
    },
    {
      label: 'Estornos e créditos',
      value: a.credits > 0 ? `− ${formatMoney(a.credits)}` : formatMoney(0),
      className: a.credits > 0 ? 'text-success' : '',
    },
  ];

  const topDay = Math.max(...a.byDay.map((d) => d.total));
  const weekdays = [1, 2, 3, 4, 5, 6, 0].map((w) => a.byWeekday[w]); // segunda primeiro
  const maxWeekday = Math.max(...weekdays.map((w) => w.total));
  const merchants = a.merchants.slice(0, 10);

  return (
    <article className="space-y-4">
      {/* Cabeçalho do relatório (tela e papel) */}
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b pb-3">
        <div>
          <p className="eyebrow">Análise de fatura</p>
          <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
            <span className="size-2.5 rounded-full" style={{ backgroundColor: cardColor ?? '#71717a' }} />
            {cardName} · {formatMonth(invoice.month)}
          </h1>
        </div>
        <dl className="text-muted-foreground flex flex-wrap gap-x-5 gap-y-1 text-xs">
          <Meta label="Compras de">{`${ddmm(a.periodStart)} a ${ddmm(a.periodEnd)}`}</Meta>
          <Meta label="Fecha">{ddmm(invoice.closing)}</Meta>
          <Meta label="Vence">{ddmm(invoice.due)}</Meta>
          <Meta label="Situação">{status}</Meta>
          <Meta label="Gerado em" className="hidden print:block">
            {new Date().toLocaleDateString('pt-BR')}
          </Meta>
        </dl>
      </header>

      <div className="bg-border grid grid-cols-2 gap-px overflow-hidden rounded-lg border md:grid-cols-3 xl:grid-cols-6 print:grid-cols-3 print:break-inside-avoid">
        {kpis.map((k) => (
          <div key={k.label} className="bg-card px-4 py-3">
            <p className="text-muted-foreground truncate text-xs">{k.label}</p>
            <p className={cn('money mt-0.5 text-lg font-semibold', k.className)}>{k.value}</p>
            <p className="money text-muted-foreground flex h-4 items-center gap-1 truncate text-[11px]">{k.note}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] print:grid-cols-1">
        <Panel title="Destaques">
          {a.insights.length ? (
            <ul className="space-y-2 text-sm">
              {a.insights.map((t) => (
                <li key={t} className="flex gap-2">
                  <span className="bg-primary mt-[7px] size-1.5 shrink-0 rounded-full" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">Poucos lançamentos para tirar conclusões.</p>
          )}
        </Panel>

        <Panel title="Categorias" aside="vs fatura anterior">
          <table className="w-full text-sm">
            <tbody>
              {a.categories.map((g) => (
                <CategoryRows key={g.id} g={g} max={a.categories[0]?.total ?? 0} total={a.expenses} />
              ))}
            </tbody>
          </table>
        </Panel>
      </div>

      <Panel title="Gasto por dia" aside="compras novas, pela data da compra">
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={a.byDay} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap="15%">
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis
                dataKey="date"
                tickFormatter={ddmm}
                tickLine={false}
                axisLine={{ stroke: 'var(--border)' }}
                tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }}
                interval="preserveStartEnd"
                minTickGap={12}
              />
              <YAxis tickFormatter={formatCompact} tickLine={false} axisLine={false} width={48} tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }} />
              <Tooltip
                isAnimationActive={false}
                cursor={{ fill: 'var(--accent)', opacity: 0.6 }}
                content={({ active, payload }) => {
                  const p = payload?.[0]?.payload as InvoiceAnalysis['byDay'][number] | undefined;
                  if (!active || !p) return null;
                  const [y, m, d] = p.date.split('-').map(Number);
                  return (
                    <div className="bg-popover text-popover-foreground rounded-md border px-3 py-2 text-xs shadow-md">
                      <p className="font-medium">
                        {weekdayShort[new Date(y, m - 1, d).getDay()]}, {ddmm(p.date)}
                      </p>
                      <p className="money">
                        {formatMoney(p.total)} · {p.count} {p.count === 1 ? 'compra' : 'compras'}
                      </p>
                    </div>
                  );
                }}
              />
              <Bar dataKey="total" radius={[3, 3, 0, 0]} isAnimationActive={false} maxBarSize={22}>
                {a.byDay.map((d) => (
                  <Cell key={d.date} fill={BAR} fillOpacity={d.total === topDay ? 1 : 0.55} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      <div className="grid gap-4 md:grid-cols-3 print:grid-cols-3">
        <Panel title="Dia da semana">
          <ul className="space-y-1.5">
            {weekdays.map((w) => (
              <MiniBar
                key={w.weekday}
                label={weekdayShort[w.weekday]}
                value={w.total}
                max={maxWeekday}
                right={formatMoney(w.total)}
                sub={`${w.count}`}
                highlight={w.total === maxWeekday && w.total > 0}
              />
            ))}
          </ul>
        </Panel>
        <Panel title="Horário" aside={a.byHour ? 'horário de Brasília' : undefined}>
          {a.byHour ? (
            <ul className="space-y-1.5">
              {a.byHour.map((h) => {
                const max = Math.max(...a.byHour!.map((x) => x.total));
                return (
                  <MiniBar
                    key={h.label}
                    label={h.label}
                    title={h.range}
                    value={h.total}
                    max={max}
                    right={formatMoney(h.total)}
                    sub={`${h.count}`}
                    highlight={h.total === max && h.total > 0}
                    wide
                  />
                );
              })}
            </ul>
          ) : (
            <p className="text-muted-foreground py-6 text-center text-xs">
              Sem horário nas compras. O horário vem das importações do banco.
            </p>
          )}
        </Panel>
        <Panel title="Faixa de valor" aside="compras novas">
          <ul className="space-y-1.5">
            {bandRows.map((b) => {
              const max = Math.max(...bandRows.map((x) => x.total));
              return (
                <MiniBar
                  key={b.label}
                  label={b.label}
                  value={b.total}
                  max={max}
                  right={formatMoney(b.total)}
                  sub={`${b.count}`}
                  highlight={b.total === max && b.total > 0}
                  wide
                />
              );
            })}
          </ul>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 print:grid-cols-2">
        <Panel title="Onde mais gastou" aside={`${a.merchants.length} estabelecimentos`}>
          <table className="w-full text-sm">
            <tbody>
              {merchants.map((m, i) => (
                <tr key={m.name} className="border-b last:border-0">
                  <td className="text-muted-foreground money w-6 py-1.5 text-xs">{i + 1}</td>
                  <td className="max-w-0 py-1.5">
                    <span className="block truncate">{m.name}</span>
                  </td>
                  <td className="text-muted-foreground money w-12 py-1.5 text-right text-xs">{m.count}×</td>
                  <td className="money w-28 py-1.5 text-right font-medium">{formatMoney(m.total)}</td>
                  <td className="text-muted-foreground money w-14 py-1.5 text-right text-xs">
                    {a.expenses > 0 ? formatPercent(m.total / a.expenses) : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <Panel title="Maiores lançamentos">
          <table className="w-full text-sm">
            <tbody>
              {a.biggest.map((t) => {
                const cat = lookup.get(t.category_id);
                return (
                  <tr
                    key={t.id}
                    onClick={() => openTransaction(t)}
                    className="hover:bg-muted/50 cursor-pointer border-b last:border-0 print:cursor-auto"
                  >
                    <td className="text-muted-foreground money w-12 py-1.5 text-xs">{ddmm(t.date)}</td>
                    <td className="max-w-0 py-1.5">
                      <span className="block truncate">{t.description || 'Sem descrição'}</span>
                      <span className="text-muted-foreground flex items-center gap-1.5 truncate text-[11px]">
                        <CategoryMark icon={lookup.iconOf(cat)} color={lookup.colorOf(cat)} />
                        {cat?.name ?? 'Sem categoria'}
                        {t.installment_total && t.installment_total > 1 ? ` · ${t.installment_number}/${t.installment_total}` : ''}
                      </span>
                    </td>
                    <td className="money w-28 py-1.5 text-right font-medium">{formatMoney(t.amount)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
      </div>

      {a.installments.length > 0 && (
        <Panel
          title="Parcelamentos nesta fatura"
          aside={`${a.installments.length} · ${formatMoney(a.installments.reduce((s, t) => s + t.amount, 0))} nesta fatura`}
        >
          <div className="divide-y sm:hidden print:hidden">
            {a.installments.map(t => {
              const left = (t.installment_total ?? 1) - (t.installment_number ?? 1);
              return <details key={t.id} className="py-3 text-sm">
                <summary className="cursor-pointer break-words">{t.description || 'Sem descrição'} · {formatMoney(t.amount)}</summary>
                <p className="text-muted-foreground mt-2">{left ? left + ' parcelas até ' + formatInvoice(shiftMonth(invoice.month, left)) : 'Última parcela'}</p>
                <button type="button" className="text-primary min-h-11" onClick={() => openTransaction(t)}>Ver lançamento ›</button>
              </details>;
            })}
          </div>
          <table className="hidden w-full text-sm sm:table print:table">
            <thead>
              <tr className="text-muted-foreground border-b text-left text-xs">
                <th className="py-1.5 font-normal">Compra</th>
                <th className="w-20 py-1.5 text-right font-normal">Parcela</th>
                <th className="w-32 py-1.5 font-normal">
                  <span className="sr-only">Progresso</span>
                </th>
                <th className="w-28 py-1.5 text-right font-normal">Nesta fatura</th>
                <th className="w-32 py-1.5 text-right font-normal">Ainda faltam</th>
                <th className="hidden w-24 py-1.5 text-right font-normal sm:table-cell print:table-cell">Termina</th>
              </tr>
            </thead>
            <tbody>
              {a.installments.map((t) => {
                const n = t.installment_number ?? 1;
                const total = t.installment_total ?? 1;
                const left = total - n;
                return (
                  <tr key={t.id} onClick={() => openTransaction(t)} className="hover:bg-muted/50 cursor-pointer border-b last:border-0 print:cursor-auto">
                    <td className="max-w-0 py-1.5">
                      <span className="block truncate">{t.description || 'Sem descrição'}</span>
                    </td>
                    <td className="money py-1.5 text-right text-xs">
                      {n}/{total}
                      {n === 1 && <span className="text-primary ml-1 text-[10px] font-medium">nova</span>}
                    </td>
                    <td className="py-1.5 pl-3">
                      <div className="bg-muted h-1.5 overflow-hidden rounded-full" aria-hidden>
                        <div className="bg-primary h-full rounded-full" style={{ width: `${(n / total) * 100}%` }} />
                      </div>
                    </td>
                    <td className="money py-1.5 text-right font-medium">{formatMoney(t.amount)}</td>
                    <td className="money text-muted-foreground py-1.5 text-right">
                      {left > 0 ? `${left}× · ${formatMoney(left * t.amount)}` : 'última'}
                    </td>
                    <td className="money text-muted-foreground hidden py-1.5 text-right text-xs sm:table-cell print:table-cell">
                      {formatInvoice(shiftMonth(invoice.month, left))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
      )}
    </article>
  );
}

function CategoryRows({ g, max, total }: { g: InvoiceAnalysis['categories'][number]; max: number; total: number }) {
  return (
    <>
      <tr className="border-t first:border-0">
        <td className="max-w-0 py-1.5 pr-2">
          <span className="flex items-center gap-2 font-medium">
            <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: g.color }} />
            <span className="truncate">{g.name}</span>
          </span>
        </td>
        <td className="hidden w-[30%] py-1.5 sm:table-cell print:table-cell">
          <div className="h-2 rounded-r-[3px]" style={{ width: `${(g.total / max) * 100}%`, minWidth: 2, backgroundColor: g.color }} />
        </td>
        <td className="money w-28 py-1.5 text-right font-medium">{formatMoney(g.total)}</td>
        <td className="money text-muted-foreground w-14 py-1.5 text-right text-xs">{formatPercent(g.total / total)}</td>
        <td className="money w-14 py-1.5 text-right text-xs">
          <Change value={change(g.total, g.previous)} goodWhenUp={false} />
        </td>
      </tr>
      {g.children.length > 1 &&
        g.children.map((c) => (
          <tr key={c.id} className="text-muted-foreground text-xs">
            <td className="max-w-0 py-0.5 pr-2 pl-4">
              <span className="block truncate">{c.name}</span>
            </td>
            <td className="hidden sm:table-cell print:table-cell">
              <div className="h-1.5 rounded-r-[3px] opacity-50" style={{ width: `${(c.total / max) * 100}%`, minWidth: 2, backgroundColor: g.color }} />
            </td>
            <td className="money py-0.5 text-right">{formatMoney(c.total)}</td>
            <td className="money py-0.5 text-right">{formatPercent(c.total / total)}</td>
            <td className="money py-0.5 text-right">
              <Change value={change(c.total, c.previous)} goodWhenUp={false} />
            </td>
          </tr>
        ))}
    </>
  );
}

function MiniBar({
  label,
  title,
  value,
  max,
  right,
  sub,
  highlight,
  wide,
}: {
  label: string;
  title?: string;
  value: number;
  max: number;
  right: string;
  sub: string;
  highlight: boolean;
  wide?: boolean;
}) {
  return (
    <li className="flex items-center gap-2 text-xs" title={title}>
      <span className={cn('shrink-0 truncate', wide ? 'w-24' : 'w-8', highlight ? 'text-foreground font-medium' : 'text-muted-foreground')}>
        {label}
      </span>
      <div className="flex h-3.5 min-w-0 flex-1 items-center">
        <div
          className="h-full rounded-r-[3px]"
          style={{ width: `${max > 0 ? (value / max) * 100 : 0}%`, minWidth: value > 0 ? 2 : 0, backgroundColor: BAR, opacity: highlight ? 1 : 0.45 }}
        />
      </div>
      <span className="text-muted-foreground money w-6 shrink-0 text-right text-[11px]">{sub}</span>
      <span className={cn('money w-24 shrink-0 text-right', highlight && 'font-medium')}>{right}</span>
    </li>
  );
}

function Panel({ title, aside, children }: { title: string; aside?: string; children: ReactNode }) {
  return (
    <section className="bg-card min-w-0 rounded-lg border p-4 print:break-inside-avoid">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-medium">{title}</h2>
        {aside && <span className="text-muted-foreground truncate text-xs">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

function Meta({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <dt className="inline">{label} </dt>
      <dd className="text-foreground money inline font-medium">{children}</dd>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <div className="text-muted-foreground rounded-lg border border-dashed px-4 py-16 text-center text-sm">{children}</div>;
}

import { ChevronLeft, ChevronRight, Printer } from 'lucide-react';
import { useAccounts } from '@/lib/accounts';
import { formatInvoice } from '@/lib/cards';
import { currentMonth, formatMonth, formatShortDate, isValidMonth, monthDiff, shiftMonth, todayISO } from '@/lib/dates';
import { addDays, groupByMonth, useForecast, type ForecastMonth } from '@/lib/forecast';
import { cn, formatMoney } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, Td, Th, THead, Tr } from '@/components/ui/table';
import { Logo } from '@/components/Logo';
import { EmptyReport } from './shared';

const BAR = 'var(--primary)';
const CHART_HEIGHT = 160; // px da área das barras

const horizons = [3, 6, 12] as const;

/** Filtros da aba Contas a pagar (vêm do endereço). */
export type PayablesFilter = {
  months: number; // horizonte do gráfico: próximos N meses
  month: string | null; // mês específico "YYYY-MM"
  from: string | null; // datas específicas "YYYY-MM-DD" (sempre as duas juntas)
  to: string | null;
  accountId: string;
  kind: 'all' | 'invoices' | 'bills';
};

type Changes = Record<string, string | null>;

const kinds = { all: 'Tudo', invoices: 'Faturas', bills: 'Outras contas' } as const;
const kindParam = { all: null, invoices: 'faturas', bills: 'contas' } as const;

/** "2026-11-05" → "05/11/2026" */
const formatDate = (iso: string) => iso.split('-').reverse().join('/');

/** Último dia do mês "YYYY-MM". */
const monthEnd = (month: string) => addDays(`${shiftMonth(month, 1)}-01`, -1);

/** Lê os filtros do endereço; datas fora de ordem são trocadas. */
export function parsePayablesFilter(params: URLSearchParams): PayablesFilter {
  const date = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(params.get(k) ?? '') ? params.get(k) : null);
  let from = date('inicio');
  let to = date('fim');
  if (from || to) {
    from ??= todayISO();
    to ??= monthEnd(from.slice(0, 7));
    if (from > to) [from, to] = [to, from];
  }
  const itens = params.get('itens');
  return {
    months: horizons.find((h) => String(h) === params.get('meses')) ?? 6,
    month: !from && isValidMonth(params.get('mes')) ? params.get('mes') : null,
    from,
    to,
    accountId: params.get('conta') ?? '',
    kind: itens === 'faturas' ? 'invoices' : itens === 'contas' ? 'bills' : 'all',
  };
}

/** Barra de filtros: período (próximos meses, mês específico ou datas), conta e tipo. */
export function PayablesFilters({ filter, onChange }: { filter: PayablesFilter; onChange: (c: Changes) => void }) {
  const { data: accounts } = useAccounts();
  const cur = currentMonth();
  const mode = filter.from ? 'datas' : filter.month ? 'mes' : String(filter.months);

  function setMode(value: string) {
    if (value === 'mes') onChange({ mes: filter.month ?? cur, inicio: null, fim: null });
    else if (value === 'datas')
      onChange({ inicio: todayISO(), fim: monthEnd(shiftMonth(cur, filter.months - 1)), mes: null });
    else onChange({ meses: value === '6' ? null : value, mes: null, inicio: null, fim: null });
  }

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center print:hidden">
      <div className="sm:w-48">
        <Select aria-label="Período" className="h-8 text-xs" value={mode} onChange={(e) => setMode(e.target.value)}>
          {horizons.map((h) => (
            <option key={h} value={h}>
              Próximos {h} meses
            </option>
          ))}
          <option value="mes">Mês específico</option>
          <option value="datas">Datas específicas</option>
        </Select>
      </div>

      {filter.month && (
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label="Mês anterior"
            disabled={filter.month <= cur}
            onClick={() => onChange({ mes: shiftMonth(filter.month!, -1) })}
          >
            <ChevronLeft />
          </Button>
          <Input
            type="month"
            aria-label="Mês"
            className="h-8 w-40 text-xs"
            value={filter.month}
            min={cur}
            onChange={(e) => isValidMonth(e.target.value) && onChange({ mes: e.target.value })}
          />
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label="Próximo mês"
            onClick={() => onChange({ mes: shiftMonth(filter.month!, 1) })}
          >
            <ChevronRight />
          </Button>
        </div>
      )}

      {filter.from && filter.to && (
        <div className="flex items-center gap-1.5 text-xs">
          <Input
            type="date"
            aria-label="De"
            className="h-8 w-36 text-xs"
            value={filter.from}
            onChange={(e) => e.target.value && onChange({ inicio: e.target.value })}
          />
          <span className="text-muted-foreground">até</span>
          <Input
            type="date"
            aria-label="Até"
            className="h-8 w-36 text-xs"
            value={filter.to}
            min={filter.from}
            onChange={(e) => e.target.value && onChange({ fim: e.target.value })}
          />
        </div>
      )}

      <div className="sm:w-44">
        <Select
          aria-label="Conta"
          className="h-8 text-xs"
          value={filter.accountId}
          onChange={(e) => onChange({ conta: e.target.value })}
        >
          <option value="">Todas as contas</option>
          {accounts
            ?.filter((a) => !a.archived)
            .map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
        </Select>
      </div>

      <div className="inline-flex shrink-0 gap-0.5">
        {(Object.keys(kinds) as PayablesFilter['kind'][]).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={filter.kind === k}
            onClick={() => onChange({ itens: kindParam[k] })}
            className={cn(
              'text-muted-foreground rounded-sm px-2.5 py-1 text-xs font-medium transition-colors',
              filter.kind === k && 'bg-primary/10 text-primary',
            )}
          >
            {kinds[k]}
          </button>
        ))}
      </div>

      <Button size="sm" variant="outline" className="sm:ml-auto" onClick={() => window.print()}>
        <Printer />
        Imprimir
      </Button>
    </div>
  );
}

type ReportProps = { filter: PayablesFilter; onSelectMonth: (month: string | null) => void };

export function ForecastReport({ filter, onSelectMonth }: ReportProps) {
  const cur = currentMonth();
  // Último mês do gráfico: o fim das datas, o mês escolhido (se passar do horizonte) ou o horizonte
  const horizonEnd = shiftMonth(cur, filter.months - 1);
  const wanted = filter.to
    ? filter.to.slice(0, 7)
    : filter.month && filter.month > horizonEnd
      ? filter.month
      : horizonEnd;
  const last = wanted < cur ? cur : wanted;
  const { data, isLoading, error } = useForecast(monthDiff(cur, last) + 1);
  const { data: accounts } = useAccounts();

  if (isLoading || !data) return <div className="bg-muted/50 h-96 animate-pulse rounded-lg border" />;
  if (error) return <p className="text-destructive text-sm">Erro ao carregar: {error.message}</p>;

  const { from, to, accountId, kind } = filter;
  const events = data.events.filter(
    (e) =>
      (!accountId || e.accountIds.includes(accountId)) &&
      (kind === 'all' || (kind === 'invoices') === (e.kind === 'invoice')) &&
      (!from || e.date >= from) &&
      (!to || e.date <= to),
  );
  // Com datas, o gráfico começa no mês do início (atrasados contam em hoje, então nunca antes do mês atual)
  const first = from && from.slice(0, 7) > cur ? from.slice(0, 7) : cur;
  const chart = groupByMonth(events, first, last < first ? first : last);

  const max = Math.max(0, ...chart.map((m) => m.payable));
  const avg = chart.reduce((s, m) => s + m.payable, 0) / chart.length;
  const sel = chart.find((m) => m.month === filter.month);
  const visible = filter.month ? chart.filter((m) => m.month === filter.month) : chart;
  const total = visible.reduce((s, m) => s + m.payable, 0);
  const count = visible.reduce((s, m) => s + m.payableCount, 0);
  const dense = chart.length > 6; // muitas colunas no papel: valores menores

  // Descrição dos filtros, para o cabeçalho impresso
  const periodLabel = from
    ? `De ${formatDate(from)} a ${formatDate(to!)}`
    : filter.month
      ? formatMonth(filter.month)
      : `Próximos ${filter.months} meses · ${formatMonth(chart[0].month)} a ${formatMonth(chart[chart.length - 1].month)}`;
  const account = accounts?.find((a) => a.id === accountId);
  const filterLabel = [periodLabel, account?.name, kind !== 'all' && kinds[kind]].filter(Boolean).join(' · ');

  return (
    <div className="space-y-3">
      {/* Cabeçalho só da impressão */}
      <div className="hidden border-b pb-3 print:flex print:items-end print:justify-between">
        <div>
          <Logo />
          <h1 className="mt-3 text-lg font-semibold tracking-tight">Contas a pagar</h1>
          <p className="text-muted-foreground text-xs">{filterLabel}</p>
        </div>
        <div className="text-right">
          <p className="text-muted-foreground text-xs">Total a pagar</p>
          <p className="money text-lg font-semibold">{formatMoney(total)}</p>
          <p className="text-muted-foreground text-[11px]">
            Gerado em {new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
          </p>
        </div>
      </div>

      <div className="bg-card rounded-lg border p-4 print:break-inside-avoid">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-sm font-medium">A pagar por mês</h2>
            <p className="text-muted-foreground text-xs print:hidden">
              Contas pendentes, faturas de cartão (no vencimento) e pagamentos agendados. Clique num mês para ver o que
              vence nele.
            </p>
          </div>
          <p className="text-muted-foreground text-xs print:hidden">
            {count} {count === 1 ? 'conta' : 'contas'} ·{' '}
            <span className="money text-foreground text-sm font-semibold">{formatMoney(total)}</span>
          </p>
        </div>

        {max === 0 ? (
          <EmptyReport>Nada a pagar com esses filtros.</EmptyReport>
        ) : (
          <div className="relative">
            {/* Linha da média: deixa óbvio quais meses estão acima do normal */}
            <div
              className="pointer-events-none absolute inset-x-0 z-0"
              style={{ top: 20 + CHART_HEIGHT - (avg / max) * CHART_HEIGHT }}
            >
              <div className="border-muted-foreground/40 border-t" />
              <span className="bg-card text-muted-foreground absolute -top-2 right-0 pl-1.5 text-[10px]">
                média <span className="money">{formatMoney(avg)}</span>
              </span>
            </div>

            <div className="flex gap-1">
              {chart.map((m) => (
                <MonthColumn
                  key={m.month}
                  m={m}
                  max={max}
                  heavy={m.payable > avg * 1.001 && m.payable > 0}
                  dense={dense}
                  selected={filter.month === m.month}
                  dimmed={!!filter.month && filter.month !== m.month}
                  onClick={() => onSelectMonth(filter.month === m.month ? null : m.month)}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {sel && (
        <p className="text-sm">
          <span className="font-medium">{formatMonth(sel.month)}</span>
          <span className="text-muted-foreground">
            {' '}
            · a pagar <span className="money text-foreground">{formatMoney(sel.payable)}</span>
            {sel.invoices > 0 && sel.bills > 0 && (
              <>
                {' '}
                (faturas <span className="money">{formatMoney(sel.invoices)}</span>, outras contas{' '}
                <span className="money">{formatMoney(sel.bills)}</span>)
              </>
            )}
          </span>
          <button
            type="button"
            onClick={() => onSelectMonth(null)}
            className="text-muted-foreground hover:text-foreground ml-3 text-xs underline-offset-4 hover:underline print:hidden"
          >
            ver todos os meses
          </button>
        </p>
      )}

      {count > 0 && (
        <Table>
          <THead>
            <tr>
              <Th className="w-28 min-w-28">Data</Th>
              <Th>Descrição</Th>
              <Th className="hidden w-56 min-w-48 md:table-cell print:table-cell print:w-40 print:min-w-0">Conta</Th>
              <Th className="w-40 min-w-36 text-right">Valor</Th>
            </tr>
          </THead>
          <tbody>
            {visible.map((m) =>
              m.events.length === 0
                ? null
                : [
                    // Cabeçalho do mês com o subtotal
                    <tr key={`h-${m.month}`} className="bg-muted/40 border-b">
                      <Td colSpan={3} className="text-xs font-medium">
                        {formatMonth(m.month)}
                      </Td>
                      <Td className="money text-muted-foreground text-right text-xs">
                        a pagar {formatMoney(m.payable)}
                      </Td>
                    </tr>,
                    ...m.events.map((e) => {
                      const { date, weekday } = formatShortDate(e.date);
                      return (
                        <Tr key={e.key}>
                          <Td className="money text-xs">
                            {date} <span className="text-muted-foreground">{weekday}</span>
                          </Td>
                          <Td className="w-full max-w-0">
                            <span className="flex items-center gap-2">
                              <span className="truncate">{e.description}</span>
                              {e.kind === 'invoice' && (
                                <span className="text-muted-foreground shrink-0 rounded border px-1 text-[11px] leading-4">
                                  FATURA
                                </span>
                              )}
                              {e.overdue && (
                                <span className="text-destructive shrink-0 text-[11px]">
                                  atrasada desde {formatShortDate(e.originalDate).date}
                                </span>
                              )}
                            </span>
                          </Td>
                          <Td className="text-muted-foreground hidden md:table-cell print:table-cell">
                            <span className="block max-w-56 truncate print:max-w-40">{e.accountName}</span>
                          </Td>
                          <Td className="money text-right">{formatMoney(-e.amount)}</Td>
                        </Tr>
                      );
                    }),
                  ],
            )}
          </tbody>
        </Table>
      )}
    </div>
  );
}

type ColumnProps = {
  m: ForecastMonth;
  max: number;
  heavy: boolean;
  dense: boolean;
  selected: boolean;
  dimmed: boolean;
  onClick: () => void;
};

/** Uma coluna = um mês: valor em cima, barra, e o resumo embaixo. */
function MonthColumn({ m, max, heavy, dense, selected, dimmed, onClick }: ColumnProps) {
  const height = max > 0 ? (m.payable / max) * CHART_HEIGHT : 0;
  const breakdown =
    m.invoices > 0
      ? `Faturas ${formatMoney(m.invoices)} · outras contas ${formatMoney(m.bills)}`
      : `${m.payableCount} contas`;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      title={breakdown}
      className={cn(
        'flex min-w-16 flex-1 flex-col items-center rounded-md px-1 pb-2 transition-colors print:min-w-0',
        'hover:bg-accent/50 focus-visible:ring-ring/50 focus-visible:ring-[3px] focus-visible:outline-none',
        selected && 'bg-accent',
        dimmed && 'opacity-50',
      )}
    >
      {/* Valor em cima da barra */}
      <div className="flex flex-col items-center justify-end" style={{ height: 20 + CHART_HEIGHT }}>
        {/* Fundo do cartão atrás do valor: a linha da média passa por trás, sem cortar o número */}
        <span
          className={cn(
            'money bg-card relative z-10 mb-1 rounded px-1 text-xs whitespace-nowrap',
            heavy ? 'font-semibold' : 'text-muted-foreground',
            selected && 'bg-accent',
            dense && 'print:px-0 print:text-[9px]',
          )}
        >
          {m.payable > 0 ? formatMoney(m.payable) : '—'}
        </span>
        <div
          className="relative z-10 w-6 rounded-t-[4px]"
          style={{ height: Math.max(height, m.payable > 0 ? 2 : 0), backgroundColor: BAR, opacity: heavy ? 1 : 0.45 }}
        />
      </div>
      <div className="border-border w-full border-t pt-1.5 text-center">
        <p className="text-sm font-medium">{formatInvoice(m.month)}</p>
        <p className="text-muted-foreground text-[11px]">
          {m.payableCount} {m.payableCount === 1 ? 'conta' : 'contas'}
        </p>
      </div>
    </button>
  );
}

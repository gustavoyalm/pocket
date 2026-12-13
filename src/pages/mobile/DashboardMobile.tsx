import { QueryIssue } from '@/components/QueryIssue';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Dot,
  MBar,
  MHeader,
  MLink,
  MMoney,
  MNote,
  MonthStepper,
  MSection,
  MSkeleton,
  MTitle,
  fmt,
  fmtShort,
  fmtSigned,
  invoiceLabel,
  monthAbbr,
} from '@/components/mobile/m';
import { SpendingHeatmap } from '@/components/mobile/SpendingHeatmap';
import { useAccounts } from '@/lib/accounts';
import { invoiceFor, isCard } from '@/lib/cards';
import { useCategories } from '@/lib/categories';
import { currentMonth, shiftMonth, todayISO } from '@/lib/dates';
import { addDays, useForecast } from '@/lib/forecast';
import { useMonthCash } from '@/lib/monthCash';
import { useMonthLimit } from '@/lib/monthLimit';
import { useCategoryReport } from '@/lib/reports';
import { cn, formatMoney } from '@/lib/utils';

const pct = (v: number) => `${Math.round(v * 100)}%`;

/** Visão geral no celular: saldo do mês, limite do mês e mapa de dias com gasto. As demais seções ficam só no desktop. */
export function DashboardMobile({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const { data: accounts } = useAccounts();
  const active = accounts?.filter((a) => !a.archived) ?? [];

  return (
    <div>
      <MHeader title="Visão geral" right={<MonthStepper month={month} onChange={(d) => setMonth(shiftMonth(month, d))} />} />
      {accounts && active.length === 0 ? (
        <MSection>
          <MNote className="text-sm">
            Comece cadastrando suas contas.{' '}
            <Link to="/contas" className="text-primary">
              Ir para Contas
            </Link>
          </MNote>
        </MSection>
      ) : (
        <>
          <BalanceSection month={month} />
          <LimitSection month={month} />
          <SpendingHeatmap month={month} />
        </>
      )}
    </div>
  );
}

function BalanceSection({ month }: { month: string }) {
  const { data: cash, error: cashError, refetch } = useMonthCash(month);
  const prevMonth = shiftMonth(month, -1);
  const { data: prev } = useMonthCash(prevMonth);
  const closed = month < currentMonth();

  if (cashError) return <QueryIssue retry={() => refetch()}>Falha ao atualizar o saldo.</QueryIssue>;
  if (!cash)
    return (
      <MSection className="pt-5">
        <MSkeleton className="h-[150px]" />
      </MSection>
    );
  const balance = cash.income - cash.payable;
  const prevBalance = prev ? prev.income - prev.payable : null;
  const receivedPct = cash.income > 0 ? cash.incomeReceived / cash.income : 0;
  const paidPct = cash.payable > 0 ? cash.paid / cash.payable : 0;

  return (
    <MSection>
      <p className="text-muted-foreground text-xs">{closed ? 'Saldo do mês' : 'Saldo previsto do mês'}</p>
      <p
        className={cn(
          'money mt-1 text-[34px] leading-10 font-semibold tracking-[-0.02em]',
          balance > 0 ? 'text-success' : balance < 0 && 'text-destructive',
        )}
      >
        <MMoney value={formatMoney(balance)} />
      </p>
      <MNote className="mt-1">
        {cash.income > 0 && `${pct(balance / cash.income)} das receitas`}
        {cash.income > 0 && prevBalance !== null && ' · '}
        {prevBalance !== null && `${monthAbbr(prevMonth)} fechou em ${formatMoney(prevBalance)}`}
      </MNote>

      <div className="mt-5 grid grid-cols-2 gap-5">
        <div>
          <div className="text-muted-foreground flex items-baseline justify-between text-xs">
            <span>Receitas</span>
            <span>{pct(receivedPct)}</span>
          </div>
          <p className="money mt-0.5 text-[17px] font-semibold">{fmt(cash.income)}</p>
          <MBar value={receivedPct} color="var(--success)" className="mt-2" />
          <MNote className="mt-1.5">falta receber {fmt(cash.income - cash.incomeReceived)}</MNote>
        </div>
        <Link
          to={month === currentMonth() ? '/contas-a-pagar' : `/contas-a-pagar?mes=${month}`}
          aria-label="Ver contas a pagar"
          className="block"
        >
          <div className="text-muted-foreground flex items-baseline justify-between text-xs">
            <span>Contas a pagar</span>
            <span>{pct(paidPct)}</span>
          </div>
          <p className="money mt-0.5 text-[17px] font-semibold">{fmt(cash.payable)}</p>
          <MBar value={paidPct} className="mt-2" />
          <MNote className="mt-1.5">
            em aberto {fmt(cash.open)} <span className="text-primary">· ver ›</span>
          </MNote>
        </Link>
      </div>
    </MSection>
  );
}

export function LimitSection({ month }: { month: string }) {
  const { status, settings, isLoading } = useMonthLimit(month);
  if (isLoading) return null;
  if (!settings?.limit)
    return (
      <MSection>
        <MTitle right={<MLink to={`/limite?mes=${month}`}>Definir</MLink>}>Limite do mês</MTitle>
        <MNote className="mt-2">Defina um teto para as contas a pagar e acompanhe quanto ainda está livre.</MNote>
      </MSection>
    );
  if (!status) return null;
  const over = status.ratio > 1;
  const tone = over ? 'var(--destructive)' : !status.onPace ? 'var(--warning)' : undefined;
  const isCurrent = month === currentMonth();
  return (
    <MSection>
      <MTitle right={<MLink to={`/limite?mes=${month}`}>Ajustar</MLink>}>Limite do mês</MTitle>
      <div className="mt-2.5 flex items-baseline gap-2">
        <span className="text-2xl font-semibold" style={{ color: tone }}>
          {over ? `+${Math.round((status.ratio - 1) * 100)}% acima` : `${status.freePct}% livre`}
        </span>
        <span className="text-muted-foreground money text-xs">
          {over ? `${fmt(-status.free)} além de` : `${fmt(status.free)} de folga em`} {fmt(status.limit)}
        </span>
      </div>
      <MBar value={status.ratio} marker={isCurrent ? status.expected : undefined} color={tone} height={8} className="mt-3" />
      <MNote className="mt-2">
        {pct(status.ratio)} usado
        {isCurrent &&
          ` no dia ${status.day} de ${status.days} · ${status.onPace ? 'dentro do ritmo' : 'acima do ritmo'} (traço = esperado para hoje)`}
      </MNote>
    </MSection>
  );
}

type CatRow = { id: string; name: string; color: string; total: number; avg: number };

export function CategoriesSection({ month, top = 5 }: { month: string; top?: number }) {
  const { data: categories } = useCategories();
  const now = useCategoryReport({ period: { from: month, to: month }, paidOnly: false, type: 'expense' });
  const base = useCategoryReport({
    period: { from: shiftMonth(month, -3), to: shiftMonth(month, -1) },
    paidOnly: false,
    type: 'expense',
  });

  const rows = useMemo<CatRow[]>(() => {
    if (!categories || !now.data) return [];
    const byId = new Map(categories.map((c) => [c.id, c]));
    const groups = new Map<string, CatRow>();
    const add = (id: string | null, key: 'total' | 'avg', v: number) => {
      const sub = id ? byId.get(id) : undefined;
      const parent = sub?.parent_id ? byId.get(sub.parent_id) : sub;
      const gid = parent?.id ?? 'none';
      const g = groups.get(gid) ?? { id: gid, name: parent?.name ?? 'Sem categoria', color: parent?.color ?? '#8e8e93', total: 0, avg: 0 };
      g[key] += v;
      groups.set(gid, g);
    };
    for (const r of now.data) add(r.categoryId, 'total', r.total);
    for (const r of base.data ?? []) add(r.categoryId, 'avg', r.total / 3);
    return [...groups.values()].filter((g) => g.total > 0).sort((a, b) => b.total - a.total);
  }, [categories, now.data, base.data]);

  if (!now.data)
    return (
      <MSection>
        <MSkeleton className="h-[240px]" />
      </MSection>
    );
  const total = rows.reduce((s, r) => s + r.total, 0);
  const TOP = top;
  const shown: CatRow[] = rows.slice(0, TOP);
  const rest = rows.slice(TOP);
  if (rest.length)
    shown.push({
      id: 'rest',
      name: `Outras ${rest.length}`,
      color: '#8e8e93',
      total: rest.reduce((s, r) => s + r.total, 0),
      avg: rest.reduce((s, r) => s + r.avg, 0),
    });
  const max = Math.max(...shown.map((r) => r.total), 1);

  return (
    <MSection className="pb-3">
      <MTitle right={<MLink to={`/relatorios?p=custom&de=${month}&ate=${month}`}>Ver todas</MLink>}>
        Despesas por categoria
      </MTitle>
      <MNote className="mt-1 mb-2">{fmt(total)} no mês · coluna à direita: vs média de 3 meses</MNote>
      {shown.length === 0 && <MNote className="py-6 text-center text-sm">Nenhuma despesa no mês.</MNote>}
      {shown.map((r) => {
        const d = r.avg > 0 ? r.total / r.avg - 1 : null;
        const dir = d === null ? 0 : d > 0.01 ? 1 : d < -0.01 ? -1 : 0;
        return (
          <div key={r.id} className="grid h-11 grid-cols-[minmax(0,1fr)_88px_44px] items-center gap-x-2.5 border-t">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Dot color={r.color} />
                <span className="truncate text-sm">{r.name}</span>
              </div>
              <div className="bg-border mt-1.5 ml-4 h-[3px] rounded-full">
                <div className="h-full rounded-full" style={{ width: `${(r.total / max) * 100}%`, background: r.color }} />
              </div>
            </div>
            <span className="money text-right text-sm font-medium">{fmt(r.total)}</span>
            <span
              className={cn(
                'money text-right text-xs',
                dir > 0 ? 'text-warning' : dir < 0 ? 'text-success' : 'text-muted-foreground',
              )}
            >
              {d === null ? 'novo' : `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(Math.round(d * 100))}%`}
            </span>
          </div>
        );
      })}
    </MSection>
  );
}

const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' });
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
function daysBetween(a: string, b: string) {
  const [ya, ma, da] = a.split('-').map(Number);
  const [yb, mb, db] = b.split('-').map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86_400_000);
}

export function UpcomingSection() {
  const { data } = useForecast(6);
  const today = todayISO();
  const until = addDays(today, 7);
  if (!data)
    return (
      <MSection>
        <MSkeleton className="h-[200px]" />
      </MSection>
    );
  const events = data.events.filter((e) => e.date <= until && e.amount < 0);
  const total = events.reduce((s, e) => s - e.amount, 0);
  return (
    <MSection className="pb-3">
      <MTitle right={<span className="money text-sm font-semibold">{fmt(total)}</span>}>Vence nos próximos 7 dias</MTitle>
      {events.length === 0 && <MNote className="py-4">Nada vencendo esta semana.</MNote>}
      {events.map((e) => {
        const [y, m, d] = e.originalDate.split('-').map(Number);
        const late = e.overdue ? daysBetween(e.originalDate, today) : 0;
        return (
          <div key={e.key} className="mt-2 flex min-h-[52px] items-center gap-3 border-t pt-2">
            <div className="w-10 shrink-0 text-center">
              <p className="text-muted-foreground text-xs tracking-[0.04em] uppercase">
                {e.overdue ? 'atras.' : weekday.format(new Date(y, m - 1, d)).replace('.', '')}
              </p>
              <p className={cn('money font-semibold', e.overdue ? 'text-destructive text-[13px]' : 'text-[17px]')}>
                {e.overdue ? ddmm(e.originalDate) : String(d).padStart(2, '0')}
              </p>
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{e.description}</p>
              <p className={cn('truncate text-xs', e.overdue ? 'text-destructive' : 'text-muted-foreground')}>
                {e.overdue ? `vencida há ${late} ${late === 1 ? 'dia' : 'dias'}` : e.accountName}
              </p>
            </div>
            <span className="money text-sm font-medium">{fmt(-e.amount)}</span>
          </div>
        );
      })}
    </MSection>
  );
}

export function NextMonthsSection() {
  // Mês atual + 6: mostra só os 6 seguintes
  const { data } = useForecast(7);
  if (!data)
    return (
      <MSection>
        <MSkeleton className="h-[170px]" />
      </MSection>
    );
  const months = data.months.slice(1, 7);
  const max = Math.max(...months.map((m) => m.payable), 1);
  const avg = months.reduce((s, m) => s + m.payable, 0) / (months.length || 1);
  const heaviest = months.reduce((b, m) => (m.payable > b.payable ? m : b), months[0]);
  return (
    <MSection>
      <MTitle right={<span className="text-muted-foreground text-xs">média {fmt(avg).split(',')[0]}/mês</span>}>
        A pagar nos próximos 6 meses
      </MTitle>
      <Link to="/relatorios?r=a-pagar&meses=6" className="mt-4 grid h-[132px] grid-cols-6 items-end gap-2.5">
        {months.map((m) => (
          <div key={m.month} className="flex h-full flex-col items-center justify-end gap-1.5">
            <span className="text-xs text-[#aeaeb2]">{m.payable > 0 ? fmtShort(m.payable) : '—'}</span>
            <div
              className="w-full rounded-t-[3px]"
              style={{
                height: Math.max(4, Math.round((m.payable / max) * 84)),
                background: m === heaviest ? 'var(--primary)' : 'color-mix(in srgb, var(--primary) 28%, transparent)',
              }}
            />
            <span className="text-muted-foreground text-xs">{monthAbbr(m.month)}</span>
          </div>
        ))}
      </Link>
      {heaviest && heaviest.payable > avg * 1.2 && (
        <MNote className="mt-3">
          {monthAbbr(heaviest.month).replace(/^./, (c) => c.toUpperCase())} é o mês mais pesado:{' '}
          {heaviest.payableCount} {heaviest.payableCount === 1 ? 'conta' : 'contas'}, {fmt(heaviest.payable)}.
        </MNote>
      )}
    </MSection>
  );
}

export function AccountsSection() {
  const { data: accounts } = useAccounts();
  const today = todayISO();
  if (!accounts) return null;
  const active = accounts.filter((a) => !a.archived);
  const total = active.reduce((s, a) => s + a.balance, 0);
  return (
    <MSection>
      <MTitle right={<span className={cn('money text-sm font-semibold', total < 0 && 'text-destructive')}>{fmtSigned(total)}</span>}>
        <Link to="/contas">Contas</Link>
      </MTitle>
      {active.map((a) => (
        <Link key={a.id} to={isCard(a) ? `/faturas?cartao=${a.id}` : '/contas'} className="mt-1 flex h-12 items-center gap-2.5 border-t">
          <Dot color={a.color} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm">{a.name}</p>
            <p className="text-muted-foreground truncate text-xs">
              {isCard(a) && a.closing_day && a.due_day
                ? `fatura aberta ${invoiceLabel(invoiceFor(today, a))}`
                : accountKind[a.type]}
            </p>
          </div>
          <span className={cn('money text-sm font-medium', a.balance < 0 && 'text-destructive')}>{fmtSigned(a.balance)}</span>
        </Link>
      ))}
    </MSection>
  );
}

const accountKind: Record<string, string> = {
  checking: 'Conta corrente',
  savings: 'Poupança',
  cash: 'Dinheiro',
  credit_card: 'Cartão de crédito',
  investment: 'Investimentos',
  other: 'Outra',
};

import { useEffect, useMemo, useState } from 'react';
import { useMonthCash } from '@/lib/monthCash';
import { QueryIssue } from '@/components/QueryIssue';
import { Link, useSearchParams } from 'react-router-dom';
import { Circle } from 'lucide-react';
import {
  MDayLabel,
  MHeader,
  MList,
  MMoney,
  MNote,
  MonthStepper,
  MSection,
  MSkeleton,
  fmt,
  monthAbbr,
  monthLabel,
} from '@/components/mobile/m';
import { PullToRefresh } from '@/components/mobile/PullToRefresh';
import { SpendingHeatmap } from '@/components/mobile/SpendingHeatmap';
import { useTransactionDialog } from '@/components/TransactionDialog';
import { useAccounts } from '@/lib/accounts';
import { categoryIcons } from '@/lib/categoryIcons';
import { useCategoryLookup } from '@/lib/categories';
import { currentMonth, isValidMonth, shiftMonth, todayISO } from '@/lib/dates';
import { isNewPurchase, useTransactions, type Transaction } from '@/lib/transactions';
import { formatMoney } from '@/lib/utils';
import { IconBox } from './TransactionsMobile';

/*
 * Bolso: o gasto do dia a dia — as compras no cartão, pela data da compra (só compras novas: à vista
 * ou 1ª parcela; parcelas antigas e contas fora do cartão ficam em Contas a pagar).
 * Mesmo topo de Contas a pagar (título + mês), o total do mês e as compras agrupadas por dia.
 */

const parse = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const lastDay = (month: string) => new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
const pad = (n: number) => String(n).padStart(2, '0');

const longDate = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long' });
const weekdayLong = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
function dayLabel(d: string, today: string) {
  if (d === today) return 'Hoje';
  const y = parse(today);
  y.setDate(y.getDate() - 1);
  if (d === `${y.getFullYear()}-${pad(y.getMonth() + 1)}-${pad(y.getDate())}`) return 'Ontem';
  const s = weekdayLong.format(parse(d));
  return s[0].toUpperCase() + s.slice(1);
}

/** Compras do dia a dia: despesa no cartão, compra nova */
const isPocket = (t: Transaction) => t.type === 'expense' && !!t.invoice_month && isNewPurchase(t);

export function BolsoMobile() {
  const [params, setParams] = useSearchParams();
  const today = todayISO();
  const now = currentMonth();
  const month = isValidMonth(params.get('mes')) ? params.get('mes')! : now;
  const setMonth = (m: string) => setParams(m === now ? {} : { mes: m }, { replace: true });
  const prevMonth = shiftMonth(month, -1);
  const cash = useMonthCash(month);
  const cur = useTransactions(month);
  const prev = useTransactions(prevMonth);
  const { data: accounts } = useAccounts();
  const cat = useCategoryLookup();
  const { openTransaction } = useTransactionDialog();
  // Dia tocado no mapa: filtra a lista (null = mês todo). Volta a null ao trocar de mês.
  const [day, setDay] = useState<string | null>(null);
  useEffect(() => setDay(null), [month]);

  // Mês atual: até hoje, comparado com o mês passado até o mesmo dia. Meses fechados: o mês inteiro.
  const isCurrent = month === now;
  const upTo = isCurrent ? Number(today.slice(8, 10)) : lastDay(month);
  const prevUpTo = `${prevMonth}-${pad(Math.min(upTo, lastDay(prevMonth)))}`;

  const data = useMemo(() => {
    if (!cur.data) return null;
    const list = cur.data
      .filter((t) => isPocket(t) && Number(t.date.slice(8, 10)) <= upTo)
      .sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
    const total = list.reduce((s, t) => s + t.amount, 0);
    const prevTotal = prev.data?.filter((t) => isPocket(t) && t.date <= prevUpTo).reduce((s, t) => s + t.amount, 0);
    const days: { date: string; rows: Transaction[]; sum: number }[] = [];
    for (const t of list) {
      let g = days[days.length - 1];
      if (g?.date !== t.date) days.push((g = { date: t.date, rows: [], sum: 0 }));
      g.rows.push(t);
      g.sum += t.amount;
    }
    return { list, total, prevTotal, days };
  }, [cur.data, prev.data, upTo, prevUpTo]);

  const accName = (id: string) => accounts?.find((a) => a.id === id)?.name ?? '';
  const diff = data && data.prevTotal != null && data.prevTotal > 0 ? data.total / data.prevTotal - 1 : null;
  const future = month > now;

  return (
    <div>
      <PullToRefresh />
      <MHeader title="Bolso" right={<MonthStepper month={month} onChange={(d) => setMonth(shiftMonth(month, d))} />} />

      {accounts?.length === 0 && <Link className="text-primary block px-5 py-4 font-medium" to="/contas">Cadastre sua primeira conta ou cartão ›</Link>}
      {cur.error && <QueryIssue retry={() => cur.refetch()}>Falha ao atualizar {monthLabel(month)}.</QueryIssue>}
      {cur.error && !data ? null : !data ? (
        <MSection>
          <MSkeleton className="h-[120px]" />
        </MSection>
      ) : (
        <MSection className="pt-4 pb-[22px]">
          <MNote className="mt-1">
            {future
              ? (data.list.length ? 'Compras novas no cartão' : 'Mês futuro: ainda sem compras.')
              : isCurrent
                ? `Compras novas no cartão até hoje, dia ${upTo}`
                : `Compras novas no cartão em ${monthLabel(month)}`}
          </MNote>
          <p className="text-[34px] leading-10 font-semibold tracking-[-0.02em]">
            <MMoney value={formatMoney(data.total)} />
          </p>
          <div className="mt-4 grid grid-cols-3">
            <div>
              <p className="text-muted-foreground text-xs">Compras</p>
              <p className="money mt-[3px] text-[15px] font-semibold">{data.list.length}</p>
            </div>
            <div className="border-l pl-3.5">
              <p className="text-muted-foreground text-xs">Por dia</p>
              <p className="money mt-[3px] text-[15px] font-semibold">{upTo > 0 && !future ? fmt(data.total / upTo) : '—'}</p>
            </div>
            <div className="border-l pl-3.5">
              <p className="text-muted-foreground text-xs">vs {monthAbbr(prevMonth)}</p>
              <p className="money mt-[3px] text-[15px] font-semibold">
                {diff === null ? '—' : `${diff > 0 ? '+' : diff < 0 ? '−' : ''}${Math.abs(Math.round(diff * 100))}%`}
              </p>
            </div>
          </div>
        </MSection>
      )}

      {prev.error && <QueryIssue retry={() => prev.refetch()}>Comparação indisponível.</QueryIssue>}
      {cash.error && <QueryIssue retry={() => cash.refetch()}>Falha ao atualizar o saldo.</QueryIssue>}
      {cash.data && (
        <div className="bg-muted/60 mx-4 mb-4 divide-y rounded-2xl px-4 text-sm">
          <Link className="flex min-h-12 items-center justify-between gap-2" to={'/contas-a-pagar?mes=' + month}>
            Ainda a pagar <strong className="money">R$ {fmt(cash.data.open)} ›</strong>
          </Link>
          <Link className="flex min-h-12 items-center justify-between gap-2" to={'/visao-geral?mes=' + month}>
            Saldo previsto <strong className="money">R$ {fmt(cash.data.income - cash.data.payable)} ›</strong>
          </Link>
        </div>
      )}
      {data && !future && (
        <SpendingHeatmap month={month} cardOnly selected={day} onSelect={setDay} />
      )}

      {!cur.error && !data && (
        <div className="space-y-2 px-4">
          {[0, 1, 2].map((i) => (
            <MSkeleton key={i} className="h-[68px] rounded-[18px]" />
          ))}
        </div>
      )}

      {data?.days.filter((g) => !day || g.date === day).map((g) => (
        <section key={g.date}>
          <MDayLabel right={g.rows.length > 1 ? fmt(g.sum) : undefined}>{dayLabel(g.date, today)}</MDayLabel>
          <MList className="mb-0">
            {g.rows.map((t) => {
              const c = cat.get(t.category_id);
              const iconName = cat.iconOf(c);
              const Icon = iconName ? categoryIcons[iconName] : undefined;
              const parcel = t.installment_total && t.installment_total > 1 ? ` · 1ª de ${t.installment_total}` : '';
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => openTransaction(t)}
                  className="active:bg-muted flex min-h-[72px] w-full items-center gap-3 px-3.5 py-3 text-left"
                >
                  <IconBox color="">{Icon ? <Icon className="size-5" /> : <Circle className="size-2.5" fill="currentColor" />}</IconBox>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[16px] font-medium">{t.description || c?.name || 'Sem descrição'}</p>
                    <p className="text-muted-foreground truncate text-[13px]">
                      {longDate.format(parse(t.date))} · {accName(t.account_id)}
                      {parcel}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="money text-[16px] font-semibold">−{fmt(t.amount)}</p>
                    <p className="text-muted-foreground max-w-[120px] truncate text-[13px]">{c?.name ?? 'Sem categoria'}</p>
                  </div>
                </button>
              );
            })}
          </MList>
        </section>
      ))}

      {data && data.list.length === 0 && (
        <MNote className="px-5 py-10 text-center text-sm">
          Nenhuma compra no cartão neste mês.
        </MNote>
      )}
      {data && day && data.list.length > 0 && !data.days.some((g) => g.date === day) && (
        <MNote className="px-5 py-10 text-center text-sm">Nenhuma compra no cartão neste dia.</MNote>
      )}

    </div>
  );
}

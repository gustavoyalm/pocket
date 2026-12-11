import { useMemo } from 'react';
import { useCategories } from './categories';
import { currentMonth, shiftMonth, todayISO } from './dates';
import { useForecast } from './forecast';
import { useCategoryReport, useMonthlyReport } from './reports';
import { isNewPurchase, useTransactions, type Transaction } from './transactions';

/**
 * "Meu mês": como está o gasto de um mês (data da compra), comparado com o mês anterior
 * e com a média dos 3 meses antes dele. Também calcula a nota de saúde do mês.
 */

export const daysInMonth = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
};

const day = (iso: string) => Number(iso.slice(8, 10));
const expenses = (txs: Transaction[] | undefined) => (txs ?? []).filter((t) => t.type === 'expense');
const sum = (txs: Transaction[]) => txs.reduce((s, t) => s + t.amount, 0);

/** Até que dia o mês "já aconteceu": hoje no mês atual, o mês inteiro no passado, nada no futuro. */
export function elapsedDays(month: string) {
  const now = currentMonth();
  if (month === now) return day(todayISO());
  return month > now ? 0 : daysInMonth(month);
}

/**
 * Gasto de cada dia do mês, pela data da transação (no cartão, o dia da compra, não o vencimento).
 * Todos os dias aparecem, inclusive os sem gasto; dias depois de `elapsed` = o que já está lançado.
 * Só compras novas: parcelas (2ª em diante) de compras de meses anteriores não são gasto "daquele dia"
 * e ficam à parte, em `oldInstallments`.
 */
export function dailySpending(transactions: Transaction[] | undefined, month: string, elapsed: number) {
  const days = daysInMonth(month);
  const exp = expenses(transactions);
  const byDay = Array.from({ length: days }, (_, i) => ({
    day: i + 1,
    date: `${month}-${String(i + 1).padStart(2, '0')}`,
    total: 0,
    count: 0,
    future: i + 1 > elapsed,
    items: [] as Transaction[],
  }));
  for (const t of exp.filter(isNewPurchase)) {
    const d = byDay[Math.min(day(t.date), days) - 1];
    d.total += t.amount;
    d.count++;
    d.items.push(t);
  }
  for (const d of byDay) d.items.sort((a, b) => b.amount - a.amount);

  const oldInstallments = exp
    .filter((t) => !isNewPurchase(t))
    .sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
  return {
    byDay,
    oldInstallments,
    oldInstallmentsTotal: sum(oldInstallments),
    oldToDate: sum(oldInstallments.filter((t) => day(t.date) <= elapsed)),
  };
}

export type DayPoint = ReturnType<typeof dailySpending>['byDay'][number];

export type HealthFactor = {
  key: string;
  label: string;
  points: number;
  max: number;
  detail: string;
};

export type Health = {
  score: number; // 0–100
  level: 'good' | 'warn' | 'bad';
  factors: HealthFactor[];
};

export function useMyMonth(month: string) {
  const isCurrent = month === currentMonth();
  const isFuture = month > currentMonth();
  const today = todayISO();
  const days = daysInMonth(month);
  // Até que dia o mês "já aconteceu": hoje no mês atual, o mês inteiro no passado, nada no futuro
  const elapsed = isCurrent ? day(today) : isFuture ? 0 : days;
  const prevMonth = shiftMonth(month, -1);
  const baseline = { from: shiftMonth(month, -3), to: prevMonth };

  const { data: categories } = useCategories();
  const cur = useTransactions(month);
  const prev = useTransactions(prevMonth);
  const history = useMonthlyReport({ period: baseline, paidOnly: false, basis: 'purchase' });
  const catNow = useCategoryReport({ period: { from: month, to: month }, paidOnly: false, type: 'expense' });
  const catAvg = useCategoryReport({ period: baseline, paidOnly: false, type: 'expense' });
  // Mesmo horizonte da visão geral: a consulta é compartilhada
  const { data: forecast } = useForecast(6);

  const data = useMemo(() => {
    if (!cur.data || !prev.data) return null;
    const curExp = expenses(cur.data);
    const prevExp = expenses(prev.data);
    const prevDays = daysInMonth(prevMonth);

    const spentToDate = sum(curExp.filter((t) => day(t.date) <= elapsed));
    const scheduled = sum(curExp.filter((t) => day(t.date) > elapsed)); // já lançado para depois de hoje
    const registered = spentToDate + scheduled;
    const income = sum(cur.data.filter((t) => t.type === 'income'));
    const pendingIncome = sum(cur.data.filter((t) => t.type === 'income' && !t.paid));
    const pendingExpense = sum(curExp.filter((t) => !t.paid));

    const prevTotal = sum(prevExp);
    const sameDay = Math.min(elapsed, prevDays);
    const prevToSameDay = sum(prevExp.filter((t) => day(t.date) <= sameDay));

    const hist = history.data ?? [];
    const histMonths = hist.filter((m) => m.expense > 0 || m.income > 0);
    const avgExpense = histMonths.length ? histMonths.reduce((s, m) => s + m.expense, 0) / histMonths.length : 0;
    const avgIncome = histMonths.length ? histMonths.reduce((s, m) => s + m.income, 0) / histMonths.length : 0;

    // Projeção de fim de mês. O mês anterior dá o "formato" do gasto (contas fixas no começo, etc.):
    // gasto até hoje × (total do mês anterior / gasto dele até o mesmo dia). Nunca menos que o já lançado.
    let projected = registered;
    if (isCurrent && elapsed < days && spentToDate > 0) {
      const shape = prevToSameDay > 0 ? prevTotal / prevToSameDay : days / elapsed;
      projected = Math.max(registered, spentToDate * Math.min(shape, days / elapsed));
    }

    const remainingDays = isCurrent ? days - elapsed : 0;
    // Quanto ainda dá para gastar por dia sem a despesa passar da receita do mês
    const freePerDay = remainingDays > 0 ? (income - registered) / remainingDays : null;

    const { byDay, oldInstallments, oldInstallmentsTotal, oldToDate } = dailySpending(cur.data, month, elapsed);

    const biggest = [...curExp].sort((a, b) => b.amount - a.amount).slice(0, 8);

    return {
      spentToDate,
      scheduled,
      registered,
      projected,
      income,
      pendingIncome,
      pendingExpense,
      prevTotal,
      prevToSameDay,
      avgExpense,
      avgIncome,
      histCount: histMonths.length,
      remainingDays,
      freePerDay,
      byDay,
      oldInstallments,
      oldInstallmentsTotal,
      oldToDate,
      biggest,
    };
  }, [cur.data, prev.data, history.data, month, prevMonth, elapsed, days, isCurrent]);

  // Categorias (pai) acima da média dos 3 meses anteriores
  const overBudget = useMemo(() => {
    if (!categories || !catNow.data || !catAvg.data || !data?.histCount) return [];
    const byId = new Map(categories.map((c) => [c.id, c]));
    const parentOf = (id: string) => {
      const c = byId.get(id);
      return c?.parent_id ? byId.get(c.parent_id) : c;
    };
    const totals = new Map<string, { name: string; now: number; avg: number }>();
    const add = (id: string, key: 'now' | 'avg', v: number) => {
      const p = parentOf(id);
      if (!p) return;
      const g = totals.get(p.id) ?? { name: p.name, now: 0, avg: 0 };
      g[key] += v;
      totals.set(p.id, g);
    };
    for (const r of catNow.data) add(r.categoryId, 'now', r.total);
    for (const r of catAvg.data) add(r.categoryId, 'avg', r.total / data.histCount);
    return [...totals.values()]
      // Acima de 15% da média e pelo menos R$ 50 a mais (ignora ruído de categorias pequenas)
      .filter((g) => g.avg > 0 && g.now > g.avg * 1.15 && g.now - g.avg >= 50)
      .sort((a, b) => b.now - b.avg - (a.now - a.avg));
  }, [categories, catNow.data, catAvg.data, data?.histCount]);

  const overdue = isCurrent ? (forecast?.events.filter((e) => e.overdue && e.amount < 0) ?? []) : [];

  const health = useMemo<Health | null>(() => {
    if (!data || isFuture) return null;
    return computeHealth({
      income: data.income,
      projected: data.projected,
      avgExpense: data.avgExpense,
      overBudget: overBudget.length,
      overBudgetNames: overBudget.map((g) => g.name),
      overdue: isCurrent ? overdue.length : null,
    });
  }, [data, overBudget, overdue.length, isCurrent, isFuture]);

  return {
    data,
    health,
    overBudget,
    overdue,
    isCurrent,
    isFuture,
    elapsed,
    days,
    prevMonth,
    isLoading: cur.isLoading || prev.isLoading,
    error: cur.error ?? prev.error,
  };
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const pct = (v: number) => `${Math.round(v * 100)}%`;

/**
 * Nota de 0 a 100, soma de quatro fatores (cada um mostra quanto valeu e por quê):
 *  • Sobra (40): quanto da receita sobra. 20% ou mais = nota cheia; zero ou negativo = 0.
 *  • Ritmo (30): projeção do mês vs média dos 3 meses anteriores. Até a média = cheia; 30% acima = 0.
 *  • Categorias (15): −5 por categoria bem acima da própria média.
 *  • Contas em dia (15): −5 por conta/fatura atrasada (só no mês atual).
 * Fatores sem base (sem histórico, mês passado sem "atrasadas") saem da conta e a nota é reescalada.
 */
function computeHealth(i: {
  income: number;
  projected: number;
  avgExpense: number;
  overBudget: number;
  overBudgetNames: string[];
  overdue: number | null;
}): Health {
  const factors: HealthFactor[] = [];

  const savings = i.income > 0 ? (i.income - i.projected) / i.income : null;
  factors.push({
    key: 'savings',
    label: 'Sobra da receita',
    max: 40,
    points: savings === null ? 0 : 40 * clamp01(savings / 0.2),
    detail:
      savings === null
        ? 'Nenhuma receita lançada no mês'
        : savings < 0
          ? `Gastos ${pct(-savings)} acima da receita`
          : `Sobra ${pct(savings)} da receita (meta: 20%)`,
  });

  if (i.avgExpense > 0) {
    const ratio = i.projected / i.avgExpense;
    factors.push({
      key: 'pace',
      label: 'Ritmo de gastos',
      max: 30,
      points: 30 * clamp01(1 - (ratio - 1) / 0.3),
      detail:
        ratio <= 1
          ? `${pct(1 - ratio)} abaixo da média de 3 meses`
          : `${pct(ratio - 1)} acima da média de 3 meses`,
    });

    factors.push({
      key: 'categories',
      label: 'Categorias sob controle',
      max: 15,
      points: Math.max(0, 15 - 5 * i.overBudget),
      detail:
        i.overBudget === 0
          ? 'Nenhuma categoria acima da média'
          : `${i.overBudgetNames.slice(0, 2).join(', ')}${i.overBudget > 2 ? ` e mais ${i.overBudget - 2}` : ''} acima da média`,
    });
  }

  if (i.overdue !== null) {
    factors.push({
      key: 'overdue',
      label: 'Contas em dia',
      max: 15,
      points: Math.max(0, 15 - 5 * i.overdue),
      detail: i.overdue === 0 ? 'Nada atrasado' : `${i.overdue} ${i.overdue === 1 ? 'conta atrasada' : 'contas atrasadas'}`,
    });
  }

  const max = factors.reduce((s, f) => s + f.max, 0);
  const score = Math.round((factors.reduce((s, f) => s + f.points, 0) / max) * 100);
  return { score, level: score >= 75 ? 'good' : score >= 50 ? 'warn' : 'bad', factors };
}

import { useMemo } from 'react';
import { useCategoryLookup } from './categories';
import { todayISO } from './dates';
import type { ProjectTransactions } from './projects';
import type { Transaction } from './transactions';

export type CatGroup = {
  id: string;
  name: string;
  color: string;
  total: number;
  settled: number;
  count: number;
  subs: [string, number][];
};

export type ProjectSummary = {
  expense: number;
  settled: number;
  open: number;
  overdue: number;
  income: number;
  received: number;
  count: number;
  /** Despesas por categoria principal, da maior para a menor */
  cats: CatGroup[];
  /** ["YYYY-MM", total de despesas], em ordem */
  months: [string, number][];
};

/** Números do projeto: pago × a pagar, receitas, por categoria e mês a mês (a tela e o PDF usam os mesmos). */
export function useProjectSummary(data: ProjectTransactions | undefined): ProjectSummary | null {
  const categories = useCategoryLookup();
  const today = todayISO();
  return useMemo((): ProjectSummary | null => {
    if (!data) return null;
    const { transactions, isSettled } = data;
    const expenses = transactions.filter((t) => t.type === 'expense');
    const incomes = transactions.filter((t) => t.type === 'income');
    const sum = (list: Transaction[]) => list.reduce((s, t) => s + t.amount, 0);
    const open = expenses.filter((t) => !isSettled(t));
    // Atrasado: só fora do cartão (no cartão quem vence é a fatura)
    const overdue = open.filter((t) => !t.invoice_month && t.date < today);

    const groups = new Map<string, CatGroup & { subMap: Map<string, number> }>();
    for (const t of expenses) {
      const sub = categories.get(t.category_id);
      const parent = categories.parentOf(sub) ?? sub;
      const key = parent?.id ?? 'none';
      const g = groups.get(key) ?? {
        id: key,
        name: parent?.name ?? 'Sem categoria',
        color: categories.colorOf(parent),
        total: 0,
        settled: 0,
        count: 0,
        subs: [],
        subMap: new Map(),
      };
      g.total += t.amount;
      if (isSettled(t)) g.settled += t.amount;
      g.count++;
      const subName = sub && sub !== parent ? sub.name : g.name;
      g.subMap.set(subName, (g.subMap.get(subName) ?? 0) + t.amount);
      groups.set(key, g);
    }
    const cats = [...groups.values()]
      .map(({ subMap, ...g }) => ({
        ...g,
        subs: [...subMap.entries()].sort((a, b) => b[1] - a[1]),
      }))
      .sort((a, b) => b.total - a.total);

    const byMonth = new Map<string, number>();
    for (const t of expenses) byMonth.set(t.date.slice(0, 7), (byMonth.get(t.date.slice(0, 7)) ?? 0) + t.amount);
    const months: [string, number][] = [...byMonth.entries()].sort((a, b) => a[0].localeCompare(b[0]));

    return {
      expense: sum(expenses),
      settled: sum(expenses) - sum(open),
      open: sum(open),
      overdue: sum(overdue),
      income: sum(incomes),
      received: sum(incomes.filter((t) => t.paid)),
      count: transactions.length,
      cats,
      months,
    };
  }, [data, categories, today]);
}

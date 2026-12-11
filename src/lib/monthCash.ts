import { useQuery } from '@tanstack/react-query';
import { supabase } from './supabase';
import { monthBounds } from './dates';
import { parseTransactions, TRANSACTION_SELECT, type Transaction } from './transactions';

/**
 * Caixa do mês ("YYYY-MM"): o que entra e o que sai das contas no mês.
 *  • Contas (fora do cartão): despesas e receitas com data no mês.
 *  • Cartões: a fatura que VENCE no mês (total já descontando estornos), não as compras do mês.
 * Pago = despesa marcada como paga; na fatura, o quanto já foi pago dela (pagamentos efetivados).
 */
export type PayableItem = {
  key: string;
  label: string;
  kind: 'invoice' | 'bills';
  total: number;
  paid: number;
  due?: string; // vencimento da fatura ("YYYY-MM-DD")
  accountId?: string; // cartão da fatura
  invoice?: string; // mês da fatura ("YYYY-MM")
  scheduled?: number; // pagamentos da fatura lançados mas ainda pendentes
  count?: number; // lançamentos na fatura
};

export type MonthCash = {
  income: number;
  incomeReceived: number;
  payable: number;
  paid: number;
  open: number;
  items: PayableItem[];
  /** Despesas fora do cartão com data no mês (as "contas"), em ordem de data */
  bills: Transaction[];
  /** Receitas com data no mês (fora do cartão; estornos no cartão já abatem a fatura), em ordem de data */
  incomes: Transaction[];
};

export function useMonthCash(month: string) {
  return useQuery({
    // 'invoices' é invalidada tanto por transações quanto por transferências (pagamento de fatura)
    queryKey: ['invoices', 'month-cash', month],
    queryFn: async (): Promise<MonthCash> => {
      const [start, end] = monthBounds(month);
      const [tx, inv, acc] = await Promise.all([
        supabase
          .from('transactions')
          .select(TRANSACTION_SELECT)
          .is('invoice_month', null)
          .gte('date', start)
          .lt('date', end),
        supabase
          .from('card_invoices')
          .select('account_id, total, paid, scheduled, due_date, transaction_count')
          .eq('invoice_month', start),
        supabase.from('accounts').select('id, name'),
      ]);
      if (tx.error) throw tx.error;
      if (inv.error) throw inv.error;
      if (acc.error) throw acc.error;
      const name = new Map(acc.data.map((a) => [a.id, a.name]));

      let income = 0;
      let incomeReceived = 0;
      let billsTotal = 0;
      let billsPaid = 0;
      const txs = parseTransactions(tx.data);
      for (const t of txs) {
        const v = t.amount;
        if (t.type === 'income') {
          income += v;
          if (t.paid) incomeReceived += v;
        } else {
          billsTotal += v;
          if (t.paid) billsPaid += v;
        }
      }

      const items: PayableItem[] = inv.data
        .map((i) => {
          const total = Math.max(0, Number(i.total ?? 0));
          return {
            key: `inv-${i.account_id}`,
            label: `Fatura ${name.get(i.account_id!) ?? 'cartão'}`,
            kind: 'invoice' as const,
            total,
            paid: Math.min(total, Number(i.paid ?? 0)),
            due: i.due_date ?? undefined,
            accountId: i.account_id ?? undefined,
            invoice: month,
            scheduled: Number(i.scheduled ?? 0),
            count: i.transaction_count ?? 0,
          };
        })
        .filter((i) => i.total > 0)
        .sort((a, b) => b.total - a.total);
      if (billsTotal > 0)
        items.push({ key: 'bills', label: 'Contas fora do cartão', kind: 'bills', total: billsTotal, paid: billsPaid });

      const payable = items.reduce((s, i) => s + i.total, 0);
      const paid = items.reduce((s, i) => s + i.paid, 0);
      const bills = txs.filter((t) => t.type === 'expense').sort((a, b) => a.date.localeCompare(b.date));
      const incomes = txs.filter((t) => t.type === 'income').sort((a, b) => a.date.localeCompare(b.date));
      return { income, incomeReceived, payable, paid, open: payable - paid, items, bills, incomes };
    },
  });
}

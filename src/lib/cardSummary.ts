import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from './supabase';
import { useAccounts, type Account } from './accounts';
import { invoiceDates, invoiceFor, isCard } from './cards';
import { currentMonth, monthDiff, shiftMonth, todayISO } from './dates';
import { parseTransactions, TRANSACTION_SELECT, type Transaction } from './transactions';

/**
 * Resumo das faturas dos cartões: faturas mês a mês, parcelamentos ativos e o que já está
 * comprometido nas próximas faturas.
 *
 * Parcelamento = transações com o mesmo installment_group. Alguns bancos (ex.: Inter) só mandam a
 * parcela do mês: as que faltam depois da última conhecida são ESTIMADAS (mesmo valor, uma por mês).
 */

/** Uma parcela, conhecida (lançada) ou estimada. */
export type Parcel = { n: number; invoice: string; amount: number; estimated: boolean; transaction?: Transaction };

export type InstallmentPurchase = {
  key: string;
  accountId: string;
  description: string;
  categoryId: string | null;
  total: number; // nº de parcelas
  amount: number; // valor da parcela (a mais recente conhecida)
  purchaseValue: number; // valor da compra (soma das parcelas)
  purchaseMonth: string; // fatura da 1ª parcela ("YYYY-MM")
  parcels: Parcel[];
  /** Parcela que cai na fatura atual do cartão (ou a próxima que ainda vai cair) */
  current: Parcel | null;
  remaining: Parcel[]; // da fatura atual em diante
  remainingValue: number;
  endInvoice: string; // fatura da última parcela
  estimated: boolean; // tem parcela estimada
  isNew: boolean; // 1ª parcela na fatura atual ou na aberta
};

export type CardInfo = {
  account: Account;
  /** Fatura a pagar agora: a primeira que ainda não venceu (ou venceu e não foi paga) */
  current: string;
  currentDue: string;
  /** Fatura que está recebendo as compras de hoje */
  open: string;
  openClosing: string;
  debt: number; // tudo já lançado no cartão e não pago (inclui parcelas futuras)
  limit: number | null;
};

export type InvoiceRow = {
  accountId: string;
  month: string;
  total: number;
  paid: number;
  scheduled: number;
  count: number;
  due: string;
};

export type MonthProjection = {
  month: string;
  installments: number; // parcelas conhecidas
  estimated: number; // parcelas estimadas
  other: number; // compras à vista e demais lançamentos já na fatura
  total: number;
};

function baseDescription(d: string) {
  return (
    d
      .replace(/\s*-?\s*(PARC(ELA)?\.?\s*)?\d{1,2}\s*\/\s*\d{1,2}\s*$/i, '')
      .replace(/\s+/g, ' ')
      .trim() || 'Sem descrição'
  );
}

export function useCardSummary() {
  const { data: accounts } = useAccounts();
  const cards = useMemo(() => (accounts ?? []).filter((a) => isCard(a) && !a.archived), [accounts]);
  const ids = cards.map((c) => c.id);
  // Desde 3 faturas antes do mês atual (para o histórico curto e para achar parcelas antigas)
  const since = shiftMonth(currentMonth(), -3);

  const query = useQuery({
    queryKey: ['invoices', 'summary', ids, since],
    enabled: ids.length > 0,
    queryFn: async () => {
      const [tx, inv] = await Promise.all([
        supabase
          .from('transactions')
          .select(TRANSACTION_SELECT)
          .in('account_id', ids)
          .gte('invoice_month', `${since}-01`)
          .order('invoice_month'),
        supabase
          .from('card_invoices')
          .select('account_id, invoice_month, total, paid, scheduled, transaction_count, due_date')
          .in('account_id', ids)
          .order('invoice_month'),
      ]);
      if (tx.error) throw tx.error;
      if (inv.error) throw inv.error;
      return {
        transactions: parseTransactions(tx.data),
        invoices: inv.data.map((i): InvoiceRow => ({
          accountId: i.account_id!,
          month: i.invoice_month!.slice(0, 7),
          total: Number(i.total ?? 0),
          paid: Number(i.paid ?? 0),
          scheduled: Number(i.scheduled ?? 0),
          count: i.transaction_count ?? 0,
          due: i.due_date!,
        })),
      };
    },
  });

  const data = useMemo(() => {
    if (!query.data) return null;
    const today = todayISO();
    const { transactions, invoices } = query.data;

    const cardInfo = new Map<string, CardInfo>(
      cards.map((account) => {
        const open = invoiceFor(today, account);
        // Fatura a pagar: a primeira que ainda tem algo a pagar e vence a partir de hoje (ou está atrasada)
        const pending = invoices
          .filter((i) => i.accountId === account.id && i.total - i.paid > 0.004 && i.month <= open)
          .sort((a, b) => a.month.localeCompare(b.month))[0];
        const current = pending?.month ?? open;
        return [
          account.id,
          {
            account,
            current,
            currentDue: invoiceDates(current, account).due,
            open,
            openClosing: invoiceDates(open, account).closing,
            debt: Math.max(0, -account.balance),
            limit: account.credit_limit != null ? Number(account.credit_limit) : null,
          },
        ];
      }),
    );

    // Parcelamentos
    const groups = new Map<string, Transaction[]>();
    for (const t of transactions) {
      if (t.type !== 'expense' || !t.installment_group || (t.installment_total ?? 0) < 2 || !t.invoice_month) continue;
      groups.set(t.installment_group, [...(groups.get(t.installment_group) ?? []), t]);
    }
    const purchases: InstallmentPurchase[] = [];
    for (const [key, list] of groups) {
      const info = cardInfo.get(list[0].account_id);
      if (!info) continue;
      const known = list
        .map((t) => ({
          n: t.installment_number ?? 1,
          invoice: t.invoice_month!.slice(0, 7),
          amount: t.amount,
          estimated: false,
          transaction: t,
        }))
        .sort((a, b) => a.n - b.n);
      const total = Math.max(...list.map((t) => t.installment_total ?? 1));
      const last = known[known.length - 1];
      const parcels: Parcel[] = [...known];
      for (let n = last.n + 1; n <= total; n++) {
        parcels.push({ n, invoice: shiftMonth(last.invoice, n - last.n), amount: last.amount, estimated: true });
      }
      const first = known[0];
      const remaining = parcels.filter((p) => p.invoice >= info.current);
      purchases.push({
        key,
        accountId: list[0].account_id,
        description: baseDescription(first.transaction.description ?? ''),
        categoryId: first.transaction.category_id,
        total,
        amount: last.amount,
        // Parcelas anteriores à primeira conhecida: mesmo valor da primeira
        purchaseValue: parcels.reduce((s, p) => s + p.amount, 0) + (first.n - 1) * first.amount,
        purchaseMonth: shiftMonth(first.invoice, -(first.n - 1)),
        parcels,
        current: remaining[0] ?? null,
        remaining,
        remainingValue: remaining.reduce((s, p) => s + p.amount, 0),
        endInvoice: parcels[parcels.length - 1].invoice,
        estimated: parcels.some((p) => p.estimated),
        isNew: first.n === 1 && (first.invoice === info.current || first.invoice === info.open),
      });
    }
    purchases.sort((a, b) => b.remainingValue - a.remainingValue);

    return { cardInfo, purchases, invoices, transactions };
  }, [query.data, cards]);

  return { cards, data, isLoading: query.isLoading || !accounts, error: query.error };
}

/** Projeção das próximas faturas (da fatura atual em diante), para os cartões escolhidos. */
export function projectMonths(
  data: NonNullable<ReturnType<typeof useCardSummary>['data']>,
  accountIds: Set<string>,
  months = 12,
): MonthProjection[] {
  const starts = [...data.cardInfo.values()]
    .filter((c) => accountIds.has(c.account.id))
    .map((c) => c.current)
    .sort();
  const start = starts[0] ?? currentMonth();
  const out: MonthProjection[] = Array.from({ length: months }, (_, i) => ({
    month: shiftMonth(start, i),
    installments: 0,
    estimated: 0,
    other: 0,
    total: 0,
  }));
  const at = (m: string) => {
    const i = monthDiff(start, m);
    return i >= 0 && i < months ? out[i] : null;
  };
  // Fatura real (lançamentos conhecidos, já com estornos) = parcelas conhecidas + o resto
  for (const inv of data.invoices) {
    if (!accountIds.has(inv.accountId)) continue;
    const row = at(inv.month);
    if (row) row.other += Math.max(0, inv.total);
  }
  for (const p of data.purchases) {
    if (!accountIds.has(p.accountId)) continue;
    for (const parcel of p.parcels) {
      const row = at(parcel.invoice);
      if (!row) continue;
      if (parcel.estimated) row.estimated += parcel.amount;
      else {
        row.installments += parcel.amount;
        row.other -= parcel.amount;
      }
    }
  }
  for (const r of out) {
    r.other = Math.max(0, r.other);
    r.total = r.installments + r.estimated + r.other;
  }
  return out;
}

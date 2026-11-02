import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from './supabase';
import { useAccounts } from './accounts';
import { formatInvoice, isCard } from './cards';
import { currentMonth, shiftMonth, todayISO } from './dates';

/**
 * Contas a pagar: o que já está cadastrado e ainda vai sair das contas de banco (tudo que não é cartão), mês a mês.
 * Nada é projetado; receitas pendentes não entram.
 *
 * Considera, na data em que o dinheiro sai:
 *  • transações pendentes das contas de banco (compras no cartão NÃO entram: quem sai do banco é a fatura)
 *  • transferências pendentes que entram/saem do conjunto de contas de banco (ex.: pagamento de fatura agendado)
 *  • faturas de cartão no vencimento, pelo que ainda falta pagar (total − pago − já agendado)
 * Pendências atrasadas entram como se fossem hoje.
 */

export type ForecastEvent = {
  key: string;
  date: string; // data em que o dinheiro se move (atrasados = hoje)
  originalDate: string;
  overdue: boolean;
  /** 'invoice' inclui pagamentos de fatura já agendados (transferência para o cartão) */
  kind: 'income' | 'expense' | 'transfer' | 'invoice';
  description: string;
  accountName: string;
  accountIds: string[]; // contas envolvidas (transferência: origem e destino), para o filtro por conta
  amount: number; // com sinal: + entra, − sai
};

/** Resumo de um mês: quanto há a pagar. */
export type ForecastMonth = {
  month: string; // "YYYY-MM"
  payable: number; // total a pagar (positivo)
  payableCount: number;
  invoices: number; // parte do "a pagar" que é fatura de cartão
  bills: number; // demais contas a pagar
  events: ForecastEvent[];
};

export function addDays(iso: string, days: number) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

/** Previsão do mês atual + os próximos (`months` meses no total). */
export function useForecast(months: number) {
  const today = todayISO();
  const lastMonth = shiftMonth(currentMonth(), months - 1);
  const end = addDays(`${shiftMonth(lastMonth, 1)}-01`, -1); // último dia do último mês
  const { data: accounts } = useAccounts();

  const pending = useQuery({
    queryKey: ['reports', 'forecast', 'transactions', end],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('transactions')
        .select('id, date, description, amount, type, account_id, category_id')
        .eq('paid', false)
        .lte('date', end);
      if (error) throw error;
      return data;
    },
  });

  const transfers = useQuery({
    queryKey: ['reports', 'forecast', 'transfers', end],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('transfers')
        .select('id, date, description, amount, from_account_id, to_account_id')
        .eq('paid', false)
        .lte('date', end);
      if (error) throw error;
      return data;
    },
  });

  const invoices = useQuery({
    queryKey: ['reports', 'forecast', 'invoices', end],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('card_invoices')
        .select('account_id, invoice_month, due_date, total, paid, scheduled')
        .lte('due_date', end);
      if (error) throw error;
      return data;
    },
  });

  const result = useMemo(() => {
    if (!accounts || !pending.data || !transfers.data || !invoices.data) return null;
    const byId = new Map(accounts.map((a) => [a.id, a]));
    const isBank = (id: string) => {
      const a = byId.get(id);
      return !!a && !a.archived && !isCard(a);
    };
    const when = (date: string) => (date < today ? today : date);

    const events: ForecastEvent[] = [];

    for (const t of pending.data) {
      if (!isBank(t.account_id)) continue; // compras no cartão entram pela fatura
      events.push({
        key: `t-${t.id}`,
        date: when(t.date),
        originalDate: t.date,
        overdue: t.date < today,
        kind: t.type,
        description: t.description || (t.type === 'income' ? 'RECEITA' : 'DESPESA'),
        accountName: byId.get(t.account_id)?.name ?? '',
        accountIds: [t.account_id],
        amount: t.type === 'income' ? Number(t.amount) : -Number(t.amount),
      });
    }

    for (const t of transfers.data) {
      const out = isBank(t.from_account_id);
      const inn = isBank(t.to_account_id);
      if (out === inn) continue; // entre duas contas de banco (ou fora delas): não muda o total
      const to = byId.get(t.to_account_id);
      events.push({
        key: `tr-${t.id}`,
        date: when(t.date),
        originalDate: t.date,
        overdue: t.date < today,
        // Saindo do banco para um cartão = pagamento de fatura agendado
        kind: out && isCard(to) ? 'invoice' : 'transfer',
        description: t.description || (isCard(to) ? `PAGAMENTO ${to?.name}` : 'TRANSFERÊNCIA'),
        accountName: `${byId.get(t.from_account_id)?.name} → ${to?.name}`,
        accountIds: [t.from_account_id, t.to_account_id],
        amount: out ? -Number(t.amount) : Number(t.amount),
      });
    }

    for (const i of invoices.data) {
      const card = byId.get(i.account_id!);
      if (!card || card.archived) continue;
      const remaining = Number(i.total) - Number(i.paid) - Number(i.scheduled);
      if (remaining <= 0.004) continue;
      events.push({
        key: `inv-${i.account_id}-${i.invoice_month}`,
        date: when(i.due_date!),
        originalDate: i.due_date!,
        overdue: i.due_date! < today,
        kind: 'invoice',
        // Mesmo padrão das descrições cadastradas: tudo maiúsculo
        description: `FATURA ${formatInvoice(i.invoice_month!.slice(0, 7)).toUpperCase()}`,
        accountName: card.name,
        accountIds: [card.id],
        amount: -remaining,
      });
    }

    // Só o que sai (receitas e transferências recebidas ficam de fora); por data, no mesmo dia as maiores primeiro
    const payables = events
      .filter((e) => e.amount < 0)
      .sort((a, b) => a.date.localeCompare(b.date) || a.amount - b.amount);

    // Atrasados já estão em "hoje", ou seja, no mês atual
    return { months: groupByMonth(payables, currentMonth(), lastMonth), events: payables };
  }, [accounts, pending.data, transfers.data, invoices.data, today, end]);

  return {
    data: result,
    isLoading: pending.isLoading || transfers.isLoading || invoices.isLoading || !accounts,
    error: pending.error ?? transfers.error ?? invoices.error,
  };
}

/** Agrupa contas a pagar por mês, de `first` a `last` ("YYYY-MM"), incluindo meses vazios. */
export function groupByMonth(events: ForecastEvent[], first: string, last: string): ForecastMonth[] {
  const list: ForecastMonth[] = [];
  for (let m = first; m <= last; m = shiftMonth(m, 1)) {
    const out = events.filter((e) => e.date.startsWith(m));
    const invoices = out.filter((e) => e.kind === 'invoice').reduce((t, e) => t - e.amount, 0);
    const payable = out.reduce((t, e) => t - e.amount, 0);
    list.push({ month: m, payable, payableCount: out.length, invoices, bills: payable - invoices, events: out });
  }
  return list;
}

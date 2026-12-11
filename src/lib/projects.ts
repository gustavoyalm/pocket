import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from './supabase';
import type { Tables } from './database.types';
import { parseTransactions, TRANSACTION_SELECT, type Transaction } from './transactions';

/** Projeto com o resumo das transações dele (todas as datas). */
export type Project = Tables<'projects'> & {
  count: number;
  expense: number;
  income: number;
  /** "YYYY-MM-DD" da primeira e da última transação; null sem transações */
  first: string | null;
  last: string | null;
};

export const DEFAULT_PROJECT_COLOR = '#6366f1';

export const projectColors = [
  '#6366f1',
  '#0ea5e9',
  '#14b8a6',
  '#22c55e',
  '#f59e0b',
  '#f97316',
  '#ef4444',
  '#ec4899',
  '#8b5cf6',
  '#64748b',
];

/** Todos os projetos, ativos primeiro e depois por nome, com totais. */
export function useProjects() {
  return useQuery({
    queryKey: ['projects'],
    queryFn: async (): Promise<Project[]> => {
      const [projects, txs] = await Promise.all([
        supabase.from('projects').select('*').order('name'),
        supabase.from('transactions').select('project_id, amount, type, date').not('project_id', 'is', null),
      ]);
      if (projects.error) throw projects.error;
      if (txs.error) throw txs.error;
      const stats = new Map<string, Pick<Project, 'count' | 'expense' | 'income' | 'first' | 'last'>>();
      for (const t of txs.data) {
        const s = stats.get(t.project_id!) ?? { count: 0, expense: 0, income: 0, first: null, last: null };
        s.count++;
        if (t.type === 'income') s.income += Number(t.amount);
        else s.expense += Number(t.amount);
        if (!s.first || t.date < s.first) s.first = t.date;
        if (!s.last || t.date > s.last) s.last = t.date;
        stats.set(t.project_id!, s);
      }
      return projects.data
        .map((p) => ({ ...p, count: 0, expense: 0, income: 0, first: null, last: null, ...stats.get(p.id) }))
        .sort((a, b) => Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name));
    },
  });
}

/** Acesso rápido por id. */
export function useProjectLookup() {
  const { data } = useProjects();
  return useMemo(() => new Map(data?.map((p) => [p.id, p])), [data]);
}

function useInvalidate() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['projects'] }),
      qc.invalidateQueries({ queryKey: ['transactions'] }),
    ]);
}

export function useSaveProject() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({
      id,
      ...values
    }: {
      id?: string;
      name: string;
      description: string | null;
      color: string;
      archived: boolean;
    }) => {
      const row = { ...values, name: values.name.trim().replace(/\s+/g, ' ') };
      const { error } = id
        ? await supabase.from('projects').update(row).eq('id', id)
        : await supabase.from('projects').insert(row);
      if (error) throw new Error(error.code === '23505' ? 'Já existe um projeto com esse nome.' : error.message);
    },
    onSuccess: invalidate,
  });
}

/** Exclui o projeto; as transações continuam, só saem do projeto. */
export function useDeleteProject() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('projects').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}

export type ProjectTransactions = {
  transactions: Transaction[];
  /** Quitada? Fora do cartão vale o "pago" da transação; no cartão, se a fatura dela já foi paga. */
  isSettled: (t: Transaction) => boolean;
};

/** Todas as transações do projeto, mais recentes primeiro, e a situação de pagamento de cada uma. */
export function useProjectTransactions(projectId: string | undefined) {
  return useQuery({
    // Sob 'invoices': transações e pagamentos de fatura (transferências) invalidam essa chave
    queryKey: ['invoices', 'project', projectId],
    enabled: !!projectId,
    queryFn: async (): Promise<ProjectTransactions> => {
      const { data, error } = await supabase
        .from('transactions')
        .select(TRANSACTION_SELECT)
        .eq('project_id', projectId!)
        .order('date', { ascending: false })
        .order('created_at', { ascending: false });
      if (error) throw error;
      const transactions = parseTransactions(data);
      const months = [...new Set(transactions.map((t) => t.invoice_month).filter((m): m is string => !!m))];
      const paidInvoices = new Set<string>();
      if (months.length) {
        const inv = await supabase.from('card_invoices').select('account_id, invoice_month, total, paid').in('invoice_month', months);
        if (inv.error) throw inv.error;
        for (const i of inv.data)
          if (Number(i.paid ?? 0) >= Number(i.total ?? 0) - 0.004) paidInvoices.add(`${i.account_id}|${i.invoice_month}`);
      }
      return {
        transactions,
        isSettled: (t) => (t.invoice_month ? paidInvoices.has(`${t.account_id}|${t.invoice_month}`) : t.paid),
      };
    },
  });
}

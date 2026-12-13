import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from './supabase';
import { currentMonth, shiftMonth, todayISO } from './dates';
import { daysInMonth } from './myMonth';
import { useMonthCash } from './monthCash';

/**
 * Limite do mês: teto em R$ para as contas a pagar do mês
 * (faturas que vencem no mês + contas fora do cartão — o "a pagar" de useMonthCash).
 * Cada mês tem o seu limite (tabela month_limits); mês sem linha = sem limite.
 */
export type MonthLimits = {
  /** "YYYY-MM" → limite em R$ */
  byMonth: Record<string, number>;
  alert80: boolean;
};

export function useMonthLimits() {
  return useQuery({
    queryKey: ['month-limits'],
    queryFn: async (): Promise<MonthLimits> => {
      const [limits, settings] = await Promise.all([
        supabase.from('month_limits').select('month, amount'),
        supabase.from('user_settings').select('limit_alert_80').maybeSingle(),
      ]);
      if (limits.error) throw limits.error;
      if (settings.error) throw settings.error;
      return {
        byMonth: Object.fromEntries(limits.data.map((r) => [r.month, Number(r.amount)])),
        alert80: settings.data?.limit_alert_80 ?? true,
      };
    },
  });
}

/** Limite do mês mais recente antes de `month` que tem limite (para "repetir"). */
export function previousLimit(byMonth: Record<string, number>, month: string): { month: string; limit: number } | null {
  const prev = Object.keys(byMonth)
    .filter((m) => m < month)
    .sort()
    .at(-1);
  return prev ? { month: prev, limit: byMonth[prev] } : null;
}

export function useSaveMonthLimit() {
  const qc = useQueryClient();
  return useMutation({
    /** limit null remove o limite do mês */
    mutationFn: async ({ month, limit, alert80 }: { month: string; limit: number | null; alert80: boolean }) => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error('Sessão expirada.');
      const now = new Date().toISOString();
      const limitReq = limit
        ? supabase.from('month_limits').upsert({ user_id: auth.user.id, month, amount: limit, updated_at: now })
        : supabase.from('month_limits').delete().eq('month', month);
      const [a, b] = await Promise.all([
        limitReq,
        supabase.from('user_settings').upsert({ user_id: auth.user.id, limit_alert_80: alert80, updated_at: now }),
      ]);
      if (a.error) throw a.error;
      if (b.error) throw b.error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['month-limits'] }),
  });
}

export type LimitStatus = {
  limit: number;
  used: number;
  /** 0–1+ do limite usado */
  ratio: number;
  /** % livre (0–100, nunca negativo) */
  freePct: number;
  free: number;
  /** fração do mês já passada: o "esperado para hoje" */
  expected: number;
  day: number;
  days: number;
  onPace: boolean;
};

export function limitStatus(limit: number, used: number, month: string): LimitStatus {
  const days = daysInMonth(month);
  const now = currentMonth();
  const day = month === now ? Number(todayISO().slice(8, 10)) : month < now ? days : 0;
  const ratio = used / limit;
  const expected = day / days;
  return {
    limit,
    used,
    ratio,
    freePct: Math.max(0, Math.round((1 - ratio) * 100)),
    free: limit - used,
    expected,
    day,
    days,
    // No mês corrente: usado até o esperado para hoje; nos outros, dentro do limite
    onPace: month === now ? ratio <= expected : ratio <= 1,
  };
}

/** Situação do limite num mês ("YYYY-MM"); null se não há limite definido. */
export function useMonthLimit(month: string) {
  const limits = useMonthLimits();
  const cash = useMonthCash(month);
  const limit = limits.data?.byMonth[month] ?? null;
  return {
    settings: limits.data ? { limit, alert80: limits.data.alert80 } : undefined,
    status: limit && cash.data ? limitStatus(limit, cash.data.payable, month) : null,
    isLoading: limits.isLoading || cash.isLoading,
  };
}

/** "A pagar" dos últimos 6 meses (o atual por último), para o histórico do limite. */
export function usePayableHistory(month: string) {
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5));
  const history = useQuery({
    queryKey: ['invoices', 'history', month],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('payable_history', { p_end: month + '-01' });
      if (error) throw error;
      return data;
    },
  });
  const rows = months.map((m) => {
    const row = history.data?.find(r => r.period === m + '-01');
    return { month: m, payable: row?.payable ?? null, income: row?.income ?? null };
  });
  return { rows, error: history.error, retry: history.refetch };
}

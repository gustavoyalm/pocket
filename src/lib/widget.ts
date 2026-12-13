import { useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';
import { useAccounts } from './accounts';
import { useCategoryLookup } from './categories';
import { currentMonth, shiftMonth } from './dates';
import { invoiceLabel } from '@/components/mobile/m';
import { useMonthCash } from './monthCash';
import { useMonthLimits } from './monthLimit';
import { supabase } from './supabase';

/** Plugin local do APK (android/.../PocketWidgetPlugin.java). */
type PocketWidgetPlugin = {
  privacy(data: { hidden: boolean }): Promise<void>;
  update(data: { updatedAt: number; month: string; limit: number | null; used: number }): Promise<void>;
  /** JSON de BillItem[] para o widget "A pagar" */
  updateBills(data: { updatedAt: number; items: string }): Promise<void>;
  clear(): Promise<void>;
};
const PocketWidget = registerPlugin<PocketWidgetPlugin>('PocketWidget');
export async function hideWidgets(hidden: boolean) {
  await PocketWidget.privacy({ hidden });
  localStorage.setItem('hideWidgets', String(hidden));
}
export const isNative = Capacitor.isNativePlatform();

// Saiu da conta: o widget deixa de mostrar o limite
if (isNative) {
  supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') PocketWidget.clear().catch(() => {});
  });
}

/** Mantém o widget do limite em dia: manda o limite e o "a pagar" do mês corrente sempre que mudam. */
function useWidgetSyncNative() {
  const month = currentMonth();
  const limits = useMonthLimits();
  const cash = useMonthCash(month);
  const limit = limits.data ? (limits.data.byMonth[month] ?? null) : undefined;
  const used = cash.data?.payable;

  useEffect(() => {
    if (limit === undefined || used === undefined) return;
    PocketWidget.update({ month, limit, used, updatedAt: Math.min(cash.dataUpdatedAt, limits.dataUpdatedAt) }).catch(() => {});
  }, [month, limit, used, cash.dataUpdatedAt, limits.dataUpdatedAt]);

  // Widget "A pagar": contas em aberto deste mês e do próximo (o widget recorta os próximos dias)
  const previous = useMonthCash(shiftMonth(month, -1));
  const next = useMonthCash(shiftMonth(month, 1));
  const { data: accounts } = useAccounts();
  const categories = useCategoryLookup();
  const bills = useMemo(() => {
    if (!cash.data || !next.data || !accounts) return null;
    const nameOf = new Map(accounts.map((a) => [a.id, a.name]));
    const items: BillItem[] = [];
    for (const [m, c] of [
      ...(previous.data ? [[shiftMonth(month, -1), previous.data] as const] : []),
      [month, cash.data],
      [shiftMonth(month, 1), next.data],
    ] as const) {
      for (const i of c.items)
        if (i.kind === 'invoice' && i.total - i.paid > 0.004)
          items.push({ date: i.due ?? `${m}-01`, title: i.label, sub: `fatura ${invoiceLabel(m)}`, value: i.total - i.paid });
      for (const t of c.bills)
        if (!t.paid)
          items.push({
            date: t.date,
            title: t.description || categories.get(t.category_id)?.name || 'Sem descrição',
            sub: nameOf.get(t.account_id) ?? '',
            value: t.amount,
          });
    }
    return JSON.stringify(items.sort((a, b) => a.date.localeCompare(b.date) || b.value - a.value));
  }, [month, previous.data, cash.data, next.data, accounts, categories]);

  useEffect(() => {
    if (bills !== null) PocketWidget.updateBills({ items: bills, updatedAt: Math.min(cash.dataUpdatedAt, next.dataUpdatedAt) }).catch(() => {});
  }, [bills, cash.dataUpdatedAt, next.dataUpdatedAt]);
}

/** Uma conta em aberto no widget "A pagar" (o "vence em N dias" é calculado no widget). */
type BillItem = { date: string; title: string; sub: string; value: number };

// Na web não há widget: nem faz as consultas (isNative é fixo durante a execução, então a ordem dos hooks não muda)
export const useWidgetSync: () => void = isNative ? useWidgetSyncNative : () => {};

/** app.pocket.finance://limite → /limite (toque no widget), com o app fechado ou aberto. */
export function useDeepLinks() {
  const navigate = useNavigate();
  useEffect(() => {
    if (!isNative) return;
    const go = (url?: string) => {
      const m = url?.match(/^app\.pocket\.finance:\/\/([^?#]*)(.*)$/);
      if (m) navigate(`/${m[1]}${m[2]}`.replace(/\/+$/, '') || '/');
    };
    App.getLaunchUrl().then((r) => go(r?.url)).catch(() => {});
    const sub = App.addListener('appUrlOpen', ({ url }) => go(url));
    return () => {
      sub.then((s) => s.remove());
    };
  }, [navigate]);
}

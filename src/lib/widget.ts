import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';
import { currentMonth } from './dates';
import { useMonthCash } from './monthCash';
import { useMonthLimits } from './monthLimit';
import { supabase } from './supabase';

/** Plugin local do APK (android/.../PocketWidgetPlugin.java). */
type PocketWidgetPlugin = {
  update(data: { month: string; limit: number | null; used: number }): Promise<void>;
  clear(): Promise<void>;
};
const PocketWidget = registerPlugin<PocketWidgetPlugin>('PocketWidget');
const isNative = Capacitor.isNativePlatform();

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
    PocketWidget.update({ month, limit, used }).catch(() => {});
  }, [month, limit, used]);
}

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

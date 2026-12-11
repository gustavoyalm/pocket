import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CreditCard } from 'lucide-react';
import { useAccounts } from '@/lib/accounts';
import { useCategoryLookup } from '@/lib/categories';
import { formatMonth, formatShortDate, todayISO } from '@/lib/dates';
import { useMonthCash } from '@/lib/monthCash';
import type { Transaction } from '@/lib/transactions';
import { cn, formatMoney } from '@/lib/utils';
import { useTransactionDialog } from './TransactionDialog';
import { CategoryMark } from './CategoryMark';
import { fmt } from './mobile/m';

type Status = 'paid' | 'scheduled' | 'overdue' | 'open';
const statusLabel: Record<Status, string> = {
  paid: 'Paga',
  scheduled: 'Agendada',
  overdue: 'Vencida',
  open: 'Em aberto',
};
const statusStyle: Record<Status, string> = {
  paid: 'bg-success/15 text-success',
  scheduled: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
  overdue: 'bg-destructive/15 text-destructive',
  open: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
};

type Row = {
  key: string;
  date: string;
  description: string;
  detail: string;
  origin: string;
  color: string;
  icon?: string | null;
  total: number;
  paid: number;
  status: Status;
  isInvoice: boolean;
  onOpen: () => void;
};

/**
 * Detalhe das contas a pagar do mês: cada fatura que vence no mês e cada conta fora do cartão,
 * com quanto já foi pago e quanto falta. É a composição do card "Contas a pagar".
 */
export function PayablesDetail({ month }: { month: string }) {
  const { data: cash, isLoading } = useMonthCash(month);
  const { data: accounts } = useAccounts();
  const categories = useCategoryLookup();
  const { openTransaction } = useTransactionDialog();
  const navigate = useNavigate();
  const [onlyOpen, setOnlyOpen] = useState(false);
  const today = todayISO();
  const accountsById = new Map(accounts?.map((a) => [a.id, a]));

  const statusOf = (date: string, total: number, paid: number, scheduled = 0): Status => {
    if (paid >= total - 0.004) return 'paid';
    if (paid + scheduled >= total - 0.004) return 'scheduled';
    return date < today ? 'overdue' : 'open';
  };

  const rows: Row[] = [
    ...(cash?.items ?? [])
      .filter((i) => i.kind === 'invoice')
      .map((i) => {
        const card = i.accountId ? accountsById.get(i.accountId) : undefined;
        const date = i.due ?? `${month}-01`;
        return {
          key: i.key,
          date,
          description: i.label,
          detail: `${i.count ?? 0} lançamentos`,
          origin: 'Cartão',
          color: card?.color ?? '#71717a',
          total: i.total,
          paid: i.paid,
          status: statusOf(date, i.total, i.paid, i.scheduled),
          isInvoice: true,
          onOpen: () => navigate(`/faturas?cartao=${i.accountId}&fatura=${i.invoice}`),
        };
      }),
    ...(cash?.bills ?? []).map((t: Transaction) => {
      const sub = categories.get(t.category_id);
      const parent = categories.parentOf(sub);
      const account = accountsById.get(t.account_id);
      return {
        key: t.id,
        date: t.date,
        description: t.description || sub?.name || 'Sem descrição',
        detail: [parent?.name, sub?.name].filter(Boolean).join(' › '),
        origin: account?.name ?? '',
        color: categories.colorOf(sub),
        icon: categories.iconOf(sub),
        total: t.amount,
        paid: t.paid ? t.amount : 0,
        status: statusOf(t.date, t.amount, t.paid ? t.amount : 0),
        isInvoice: false,
        onOpen: () => openTransaction(t),
      };
    }),
  ].sort((a, b) => a.date.localeCompare(b.date) || b.total - a.total);

  const visible = onlyOpen ? rows.filter((r) => r.status !== 'paid') : rows;
  const total = cash?.payable ?? 0;
  const paid = cash?.paid ?? 0;

  const open = total - paid;

  return (
    <section className="flex min-w-0 flex-col">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-semibold">Contas a pagar · {formatMonth(month).toLowerCase()}</h2>
          <p className="money text-muted-foreground mt-1 h-4 text-xs">
            {formatMoney(total)} · 
            <span className="text-success">{formatMoney(paid)} pagas</span>
            {open > 0.004 && <> · {formatMoney(open)} em aberto</>}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3 text-[13px]">
          {[
            [false, 'Todas'],
            [true, 'Em aberto'],
          ].map(([v, label]) => (
            <button
              key={String(v)}
              type="button"
              aria-pressed={onlyOpen === v}
              onClick={() => setOnlyOpen(v as boolean)}
              className={cn(
                onlyOpen === v ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {label as string}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="bg-muted/60 mt-3 h-32 animate-pulse rounded-md" />
      ) : visible.length === 0 ? (
        <p className="text-muted-foreground py-8 text-center text-sm">
          {rows.length ? 'Tudo pago neste mês.' : 'Nenhuma conta a pagar neste mês.'}
        </p>
      ) : (
        <ul className="-mx-2 mt-3 max-h-[22rem] overflow-y-auto border-t">
          {visible.map((r) => {
            const left = Math.max(0, r.total - r.paid);
            const partial = r.paid > 0.004 && left > 0.004;
            return (
              <li key={r.key} className="border-b">
                <button
                  type="button"
                  onClick={r.onOpen}
                  title={`${r.description}${r.detail ? ` · ${r.detail}` : ''}${r.origin ? ` · ${r.origin}` : ''}`}
                  className="hover:bg-muted/50 flex h-10 w-full items-center gap-2.5 px-2 text-left"
                >
                  <span
                    className={cn(
                      'money w-10 shrink-0 text-[11px]',
                      r.status === 'overdue' ? 'text-destructive' : 'text-muted-foreground',
                    )}
                  >
                    {formatShortDate(r.date).date}
                  </span>
                  {r.isInvoice ? (
                    <CreditCard className="size-3.5 shrink-0" style={{ color: r.color }} />
                  ) : (
                    <CategoryMark icon={r.icon} color={r.color} />
                  )}
                  <span className={cn('min-w-0 flex-1 truncate text-sm', r.isInvoice && 'font-medium')}>
                    {r.description}
                  </span>
                  <span className={cn('shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium', statusStyle[r.status])}>
                    {statusLabel[r.status]}
                  </span>
                  <span className="w-24 shrink-0 text-right">
                    <span className="money block text-sm font-medium">{fmt(partial ? left : r.total)}</span>
                    {partial && (
                      <span className="money text-muted-foreground block text-[10px]">de {fmt(r.total)}</span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

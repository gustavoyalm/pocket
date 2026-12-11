import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { MHeader, MNote, MSection, MSkeleton, MTitle, fmt, invoiceLabel, monthAbbr } from '@/components/mobile/m';
import { useAccounts } from '@/lib/accounts';
import { useCategoryLookup } from '@/lib/categories';
import { currentMonth, isValidMonth, shiftMonth, todayISO } from '@/lib/dates';
import { useMonthCash, type MonthCash } from '@/lib/monthCash';
import { useMonthLimit } from '@/lib/monthLimit';
import { useToggleTransactionPaid, type Transaction } from '@/lib/transactions';
import { useIsMobile } from '@/lib/useMediaQuery';
import { cn, formatMoney } from '@/lib/utils';
import { PullToRefresh } from '@/components/mobile/PullToRefresh';

const monthLong = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];
const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' });

function daysBetween(a: string, b: string) {
  const [ya, ma, da] = a.split('-').map(Number);
  const [yb, mb, db] = b.split('-').map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86_400_000);
}

/** Contas a pagar do mês no celular: resumo e o que está em aberto. */
export function Payables() {
  const [params, setParams] = useSearchParams();
  const today = currentMonth();
  const month = isValidMonth(params.get('mes')) ? params.get('mes')! : today;
  const isMobile = useIsMobile();
  if (!isMobile) return <Navigate to={month === today ? '/' : `/?mes=${month}`} replace />;
  const setMonth = (m: string) => setParams(m === today ? {} : { mes: m }, { replace: true });
  return <PayablesMobile month={month} setMonth={setMonth} />;
}

function PayablesMobile({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const { data: cash } = useMonthCash(month);
  const prevMonth = shiftMonth(month, -1);
  const { data: prev } = useMonthCash(prevMonth);
  const back = month === currentMonth() ? '/' : `/?mes=${month}`;

  return (
    <div>
      <PullToRefresh />
      <MHeader
        title="Contas a pagar"
        back={back}
        right={
          <div className="flex items-center">
            <button
              type="button"
              aria-label="Mês anterior"
              onClick={() => setMonth(shiftMonth(month, -1))}
              className="text-muted-foreground flex h-11 w-9 items-center justify-center"
            >
              <ChevronLeft className="size-[18px]" />
            </button>
            <span className="text-sm font-medium">{monthAbbr(month)}</span>
            <button
              type="button"
              aria-label="Próximo mês"
              onClick={() => setMonth(shiftMonth(month, 1))}
              className="text-muted-foreground flex h-11 w-9 items-center justify-center"
            >
              <ChevronRight className="size-[18px]" />
            </button>
          </div>
        }
      />
      {!cash ? (
        <MSection>
          <MSkeleton className="h-[400px]" />
        </MSection>
      ) : (
        <>
          <SummarySection month={month} cash={cash} prev={prev} prevMonth={prevMonth} />
          <OpenSection month={month} cash={cash} />
        </>
      )}
    </div>
  );
}

function SummarySection({
  month,
  cash,
  prev,
  prevMonth,
}: {
  month: string;
  cash: MonthCash;
  prev?: MonthCash;
  prevMonth: string;
}) {
  const { status } = useMonthLimit(month);
  const paidPct = cash.payable > 0 ? cash.paid / cash.payable : 0;
  const count = cash.bills.length + cash.items.filter((i) => i.kind === 'invoice').length;
  const vs = prev && prev.payable > 0 ? cash.payable / prev.payable - 1 : null;
  return (
    <MSection className="pt-4 pb-[22px]">
      <p className="money text-[34px] leading-10 font-semibold tracking-[-0.02em]">{formatMoney(cash.payable)}</p>
      <MNote className="mt-1">
        {vs !== null &&
          `${vs > 0 ? '+' : vs < 0 ? '−' : ''}${Math.abs(Math.round(vs * 100))}% vs ${monthLong[Number(prevMonth.slice(5, 7)) - 1]} (${fmt(prev!.payable)}) · `}
        {count} {count === 1 ? 'conta' : 'contas'}
      </MNote>
      {cash.payable > 0 && (
        <div className="mt-4 flex h-2 gap-0.5 overflow-hidden rounded-full">
          {cash.paid > 0 && <div className="bg-foreground" style={{ width: `${paidPct * 100}%` }} />}
          {cash.open > 0.004 && <div style={{ width: `${(1 - paidPct) * 100}%`, background: 'var(--warning)' }} />}
        </div>
      )}
      <div className="mt-3 grid grid-cols-3">
        <div>
          <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <span className="bg-foreground size-2 rounded-[2px]" />
            Pago
          </p>
          <p className="money mt-[3px] text-[15px] font-semibold">{fmt(cash.paid)}</p>
        </div>
        <div className="border-l pl-3.5">
          <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <span className="size-2 rounded-[2px]" style={{ background: 'var(--warning)' }} />
            Em aberto
          </p>
          <p className="money mt-[3px] text-[15px] font-semibold">{fmt(cash.open)}</p>
        </div>
        <Link to={`/limite?mes=${month}`} className="block border-l pl-3.5">
          <p className="text-muted-foreground text-xs">Do limite</p>
          <p className="money mt-[3px] text-[15px] font-semibold">
            {status ? `${Math.round(status.ratio * 100)}%` : 'definir'}{' '}
            <span className="text-primary text-xs font-medium">›</span>
          </p>
        </Link>
      </div>
    </MSection>
  );
}

type OpenRow = {
  key: string;
  date: string;
  title: string;
  sub: string;
  overdue: boolean;
  value: number;
  bill?: Transaction;
  href?: string;
};

function OpenSection({ month, cash }: { month: string; cash: MonthCash }) {
  const { data: accounts } = useAccounts();
  const categories = useCategoryLookup();
  const toggle = useToggleTransactionPaid();
  const today = todayISO();
  const nameOf = new Map(accounts?.map((a) => [a.id, a.name]));

  const when = (date: string) => {
    const d = daysBetween(today, date);
    if (d < 0) return `venceu há ${-d} ${d === -1 ? 'dia' : 'dias'}`;
    if (d === 0) return 'vence hoje';
    return `vence em ${d} ${d === 1 ? 'dia' : 'dias'}`;
  };

  const rows: OpenRow[] = [
    ...cash.items
      .filter((i) => i.kind === 'invoice' && i.total - i.paid > 0.004)
      .map((i) => {
        const date = i.due ?? `${month}-01`;
        return {
          key: i.key,
          date,
          title: i.label,
          sub: `${invoiceLabel(month)} · ${when(date)}`,
          overdue: date < today,
          value: i.total - i.paid,
          href: `/faturas?cartao=${i.accountId}&fatura=${i.invoice}`,
        };
      }),
    ...cash.bills
      .filter((t) => !t.paid)
      .map((t) => ({
        key: t.id,
        date: t.date,
        title: t.description || categories.get(t.category_id)?.name || 'Sem descrição',
        sub: `${nameOf.get(t.account_id) ?? ''} · ${when(t.date)}`,
        overdue: t.date < today,
        value: t.amount,
        bill: t,
      })),
  ].sort((a, b) => a.date.localeCompare(b.date) || b.value - a.value);

  return (
    <MSection className="pb-2">
      <MTitle right={<span className="text-muted-foreground text-xs">{rows.length} {rows.length === 1 ? 'conta' : 'contas'}</span>}>
        Em aberto
      </MTitle>
      {rows.length === 0 && <MNote className="py-4">Tudo pago neste mês.</MNote>}
      {rows.map((r) => {
        const [y, m, d] = r.date.split('-').map(Number);
        const body = (
          <>
            <div className="w-10 shrink-0 text-center">
              <p className="text-muted-foreground text-[11px] tracking-[0.04em] uppercase">
                {weekday.format(new Date(y, m - 1, d)).replace('.', '')}
              </p>
              <p className={cn('money mt-px text-[17px] font-semibold', r.overdue && 'text-destructive')}>
                {String(d).padStart(2, '0')}
              </p>
            </div>
            <div className="min-w-0 flex-1 py-2">
              <p className="text-[15px] leading-snug font-medium break-words">{r.title}</p>
              <div className="mt-0.5 flex items-baseline justify-between gap-2">
                <p className={cn('min-w-0 truncate text-xs', r.overdue ? 'text-destructive' : 'text-warning')}>{r.sub}</p>
                <span className="money shrink-0 text-[15px] font-medium">{fmt(r.value)}</span>
              </div>
            </div>
          </>
        );
        return (
          <div key={r.key} className="mt-2 flex min-h-[60px] items-center gap-3 border-t">
            {r.href ? (
              <Link to={r.href} className="flex min-w-0 flex-1 items-center gap-3">
                {body}
                <span className="flex h-9 w-10 items-center justify-center">
                  <ChevronRight className="size-4 text-[#4a4e58]" />
                </span>
              </Link>
            ) : (
              <>
                {body}
                <button
                  type="button"
                  aria-label="Marcar como paga"
                  disabled={toggle.isPending}
                  onClick={() => r.bill && toggle.mutate({ id: r.bill.id, paid: true })}
                  className="text-muted-foreground flex h-9 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--input)] disabled:opacity-50"
                >
                  <Check className="size-4" strokeWidth={2.2} />
                </button>
              </>
            )}
          </div>
        );
      })}
    </MSection>
  );
}

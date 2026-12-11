import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Dot, MHeader, MNote, MSection, MSkeleton, MTitle, fmt, invoiceLabel, monthAbbr } from '@/components/mobile/m';
import { useAccounts } from '@/lib/accounts';
import { useCategoryLookup } from '@/lib/categories';
import { currentMonth, isValidMonth, monthBounds, shiftMonth, todayISO } from '@/lib/dates';
import { useMonthCash, type MonthCash } from '@/lib/monthCash';
import { useMonthLimit } from '@/lib/monthLimit';
import { supabase } from '@/lib/supabase';
import { parseTransactions, TRANSACTION_SELECT, useToggleTransactionPaid, type Transaction } from '@/lib/transactions';
import { useIsMobile } from '@/lib/useMediaQuery';
import { cn, formatMoney } from '@/lib/utils';
import { PullToRefresh } from '@/components/mobile/PullToRefresh';

const monthLong = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' });
const BILLS_COLOR = '#5A9BC9';

function daysBetween(a: string, b: string) {
  const [ya, ma, da] = a.split('-').map(Number);
  const [yb, mb, db] = b.split('-').map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86_400_000);
}

/** Lançamentos de todas as faturas que vencem no mês ("YYYY-MM"). */
function useMonthInvoiceTransactions(month: string) {
  return useQuery({
    queryKey: ['transactions', 'invoices-of-month', month],
    queryFn: async (): Promise<Transaction[]> => {
      const [start] = monthBounds(month);
      const { data, error } = await supabase.from('transactions').select(TRANSACTION_SELECT).eq('invoice_month', start);
      if (error) throw error;
      return parseTransactions(data);
    },
  });
}

/** Contas a pagar do mês no celular: resumo, o que está em aberto, mapa por categoria e de onde vem. */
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
  const { data: invoiceTx } = useMonthInvoiceTransactions(month);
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
          <CategorySection month={month} cash={cash} invoiceTx={invoiceTx} />
          <OriginSection month={month} cash={cash} />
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
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-medium">{r.title}</p>
              <p className={cn('mt-0.5 truncate text-xs', r.overdue ? 'text-destructive' : 'text-warning')}>{r.sub}</p>
            </div>
            <span className="money text-[15px] font-medium">{fmt(r.value)}</span>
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

type CatItem = { key: string; title: string; sub: string; value: number; paid: boolean };
type CatGroup = { id: string; name: string; color: string; total: number; paid: number; items: CatItem[] };

function useCategoryGroups(month: string, cash: MonthCash, invoiceTx: Transaction[] | undefined) {
  const categories = useCategoryLookup();
  const { data: accounts } = useAccounts();
  return useMemo(() => {
    if (!invoiceTx || !accounts) return null;
    const nameOf = new Map(accounts.map((a) => [a.id, a.name]));
    const groups = new Map<string, CatGroup>();
    const today = todayISO();
    const groupOf = (categoryId: string | null) => {
      const sub = categories.get(categoryId);
      const parent = categories.parentOf(sub) ?? sub;
      const id = parent?.id ?? 'none';
      let g = groups.get(id);
      if (!g) {
        g = { id, name: parent?.name ?? 'Sem categoria', color: categories.colorOf(parent), total: 0, paid: 0, items: [] };
        groups.set(id, g);
      }
      return { g, sub };
    };

    // Contas fora do cartão: uma linha por lançamento
    for (const t of cash.bills) {
      const { g, sub } = groupOf(t.category_id);
      g.total += t.amount;
      if (t.paid) g.paid += t.amount;
      const account = nameOf.get(t.account_id) ?? '';
      g.items.push({
        key: t.id,
        title: t.description || sub?.name || 'Sem descrição',
        sub: `${account} · ${t.paid ? 'pago' : t.date < today ? 'venceu' : 'vence'} ${ddmm(t.date)}`,
        value: t.amount,
        paid: t.paid,
      });
    }

    // Faturas que vencem no mês: lançamentos somados por cartão + subcategoria, ajustados ao total da fatura
    for (const inv of cash.items) {
      if (inv.kind !== 'invoice' || !inv.accountId) continue;
      const parts = new Map<string, { categoryId: string | null; value: number; desc: string | null; n: number }>();
      for (const t of invoiceTx) {
        if (t.account_id !== inv.accountId) continue;
        const k = t.category_id ?? 'none';
        const p = parts.get(k) ?? { categoryId: t.category_id, value: 0, desc: t.description, n: 0 };
        p.value += t.type === 'income' ? -t.amount : t.amount;
        p.n += 1;
        parts.set(k, p);
      }
      const positive = [...parts.values()].filter((p) => p.value > 0);
      const sum = positive.reduce((s, p) => s + p.value, 0);
      if (sum <= 0) continue;
      const scale = inv.total / sum;
      const paidRatio = inv.total > 0 ? inv.paid / inv.total : 0;
      const label = `fatura ${nameOf.get(inv.accountId) ?? 'cartão'} ${monthAbbr(month)}`;
      for (const p of positive) {
        const { g, sub } = groupOf(p.categoryId);
        const v = p.value * scale;
        g.total += v;
        g.paid += v * paidRatio;
        g.items.push({
          key: `${inv.key}-${p.categoryId}`,
          title: p.n === 1 && p.desc ? p.desc : sub?.name ?? g.name,
          sub: label,
          value: v,
          paid: paidRatio >= 0.999,
        });
      }
    }

    const list = [...groups.values()].filter((g) => g.total > 0.004).sort((a, b) => b.total - a.total);
    for (const g of list) g.items.sort((a, b) => b.value - a.value);
    const MAX = 9;
    if (list.length <= MAX) return list;
    const rest = list.slice(MAX - 1);
    return [
      ...list.slice(0, MAX - 1),
      {
        id: 'rest',
        name: `Outras ${rest.length}`,
        color: '#6B717D',
        total: rest.reduce((s, g) => s + g.total, 0),
        paid: rest.reduce((s, g) => s + g.paid, 0),
        items: rest.flatMap((g) => g.items).sort((a, b) => b.value - a.value),
      },
    ];
  }, [month, cash, invoiceTx, accounts, categories]);
}

type Rect = { g: CatGroup; x: number; y: number; w: number; h: number };

/** Treemap "squarified": blocos com área proporcional ao valor, o mais quadrados possível. */
function squarify(groups: CatGroup[], W: number, H: number): Rect[] {
  const grand = groups.reduce((s, g) => s + g.total, 0);
  if (grand <= 0 || W <= 0) return [];
  const nodes = groups.map((g) => ({ g, a: (g.total / grand) * W * H }));
  const worst = (row: typeof nodes, side: number) => {
    const s = row.reduce((t, n) => t + n.a, 0);
    const mx = Math.max(...row.map((n) => n.a));
    const mn = Math.min(...row.map((n) => n.a));
    return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn));
  };
  const rects: Rect[] = [];
  let x = 0;
  let y = 0;
  let w = W;
  let h = H;
  let rest = nodes.slice();
  while (rest.length) {
    const side = Math.min(w, h);
    const row = [rest[0]];
    let i = 1;
    while (i < rest.length && worst([...row, rest[i]], side) <= worst(row, side)) row.push(rest[i++]);
    rest = rest.slice(i);
    const s = row.reduce((t, n) => t + n.a, 0);
    if (w >= h) {
      const rw = s / h;
      let yy = y;
      for (const n of row) {
        const rh = n.a / rw;
        rects.push({ g: n.g, x, y: yy, w: rw, h: rh });
        yy += rh;
      }
      x += rw;
      w -= rw;
    } else {
      const rh = s / w;
      let xx = x;
      for (const n of row) {
        const rw = n.a / rh;
        rects.push({ g: n.g, x: xx, y, w: rw, h: rh });
        xx += rw;
      }
      y += rh;
      h -= rh;
    }
  }
  return rects;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(350);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

function CategorySection({ month, cash, invoiceTx }: { month: string; cash: MonthCash; invoiceTx?: Transaction[] }) {
  const groups = useCategoryGroups(month, cash, invoiceTx);
  const [ref, W] = useWidth<HTMLDivElement>();
  const [selId, setSelId] = useState<string | null>(null);
  const H = 248;
  const GAP = 4;

  if (!groups)
    return (
      <MSection>
        <MSkeleton className="h-[300px]" />
      </MSection>
    );
  if (groups.length === 0) return null;

  const grand = groups.reduce((s, g) => s + g.total, 0);
  const rects = squarify(groups, W, H);
  const sel = groups.find((g) => g.id === selId) ?? groups[0];

  return (
    <MSection>
      <MTitle right={<span className="text-muted-foreground text-xs">toque para detalhar</span>}>Por categoria</MTitle>
      <MNote className="mt-[3px]">Faturas que vencem no mês, por categoria, e contas fora do cartão</MNote>

      <div ref={ref} className="relative mt-3.5" style={{ height: H }}>
        {rects.map(({ g, x, y, w, h }) => {
          const on = sel.id === g.id;
          const big = w > 110 && h > 80;
          const mid = w > 64 && h > 52;
          const pct = Math.round((g.total / grand) * 100);
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => setSelId(g.id)}
              aria-label={`${g.name}, ${pct}% das contas a pagar`}
              aria-pressed={on}
              className={cn(
                'text-foreground absolute box-border flex flex-col items-start gap-0.5 overflow-hidden rounded-[10px] border text-left',
                mid ? 'p-2.5' : 'p-1.5',
              )}
              style={{
                left: x + GAP / 2,
                top: y + GAP / 2,
                width: Math.max(0, w - GAP),
                height: Math.max(0, h - GAP),
                background: `color-mix(in srgb, ${g.color} ${on ? 33 : 18}%, transparent)`,
                borderColor: on ? g.color : `color-mix(in srgb, ${g.color} 33%, transparent)`,
              }}
            >
              <span className={cn('max-w-full truncate font-semibold', mid ? 'text-xs' : 'text-[10px]')}>{g.name}</span>
              {mid && (
                <span className={cn('money leading-[1.1] font-bold tracking-[-0.02em]', big ? 'text-[26px]' : 'text-[17px]')}>
                  {pct}%
                </span>
              )}
              {big && <span className="money text-foreground/70 text-[11px]">{fmt(g.total)}</span>}
              <span className="absolute inset-x-0 bottom-0 h-[3px] bg-black/25">
                <span className="block h-full" style={{ width: `${(g.paid / g.total) * 100}%`, background: g.color }} />
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-[11px] text-[#6b717d]">Faixa embaixo de cada bloco: quanto já foi pago.</p>

      <div className="mt-3.5">
        <div className="flex items-baseline gap-2">
          <Dot color={sel.color} />
          <span className="flex-1 text-sm font-semibold">{sel.name}</span>
          <span className="money text-muted-foreground text-xs">
            {fmt(sel.total)} · {sel.paid >= sel.total - 0.004 ? 'tudo pago' : `falta ${fmt(sel.total - sel.paid)}`}
          </span>
        </div>
        {sel.items.map((i) => (
          <div key={i.key} className="mt-1.5 flex min-h-11 items-center gap-2.5 border-t">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">{i.title}</p>
              <p className={cn('mt-px truncate text-xs', i.paid ? 'text-muted-foreground' : 'text-warning')}>{i.sub}</p>
            </div>
            <span className="money text-sm font-medium">{fmt(i.value)}</span>
          </div>
        ))}
      </div>
    </MSection>
  );
}

function OriginSection({ month, cash }: { month: string; cash: MonthCash }) {
  const { data: accounts } = useAccounts();
  const categories = useCategoryLookup();
  const colorOf = new Map(accounts?.map((a) => [a.id, a.color]));
  if (cash.payable <= 0) return null;

  const fmtDay = (iso: string) => ddmm(iso);
  const invoices = cash.items.filter((i) => i.kind === 'invoice');
  const billsItem = cash.items.find((i) => i.kind === 'bills');
  const billNames = [
    ...new Set(cash.bills.map((t) => (t.description || categories.get(t.category_id)?.name || '').toLowerCase()).filter(Boolean)),
  ];

  const rows = [
    ...invoices.map((i) => {
      return {
        key: i.key,
        name: i.label,
        sub: [
          invoiceLabel(month),
          i.paid >= i.total - 0.004 ? 'paga' : i.due ? `vence ${fmtDay(i.due)}` : null,
          `${i.count ?? 0} lançamentos`,
        ]
          .filter(Boolean)
          .join(' · '),
        value: i.total,
        color: (i.accountId && colorOf.get(i.accountId)) || '#8E6BD9',
        href: `/faturas?cartao=${i.accountId}&fatura=${i.invoice}`,
      };
    }),
    ...(billsItem
      ? [
          {
            key: 'bills',
            name: 'Fora do cartão',
            sub: billNames.slice(0, 5).join(', ') + (billNames.length > 5 ? '…' : ''),
            value: billsItem.total,
            color: BILLS_COLOR,
            href: `/transacoes?mes=${month}`,
          },
        ]
      : []),
  ];

  return (
    <MSection className="pb-3">
      <MTitle right={<span className="text-muted-foreground text-xs">cartão × fora do cartão</span>}>De onde vem</MTitle>
      <div className="mt-3.5 flex h-2 gap-0.5 overflow-hidden rounded-full">
        {rows.map((r) => (
          <div key={r.key} style={{ width: `${(r.value / cash.payable) * 100}%`, background: r.color }} />
        ))}
      </div>
      {rows.map((r) => (
        <Link key={r.key} to={r.href} className="mt-2.5 flex min-h-[52px] items-center gap-2.5 border-t">
          <Dot color={r.color} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{r.name}</p>
            <p className="text-muted-foreground mt-0.5 truncate text-xs">{r.sub}</p>
          </div>
          <span className="money text-sm font-medium">{fmt(r.value)}</span>
          <ChevronRight className="size-[15px] text-[#4a4e58]" />
        </Link>
      ))}
    </MSection>
  );
}

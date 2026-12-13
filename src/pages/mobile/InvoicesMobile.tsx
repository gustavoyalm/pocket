import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { CreditCard } from 'lucide-react';
import { Dot, MBar, MHeader, MList, MMoney, MNote, MPrimaryButton, MTabs, fmt, fmtK, invoiceLabel, monthAbbr } from '@/components/mobile/m';
import { useTransactionDialog } from '@/components/TransactionDialog';
import type { Account } from '@/lib/accounts';
import { formatInvoice, invoiceStatus, type Invoice, type InvoiceStatus } from '@/lib/cards';
import { useCategoryLookup } from '@/lib/categories';
import { shiftMonth } from '@/lib/dates';
import type { Transaction } from '@/lib/transactions';
import { cn } from '@/lib/utils';
import { PullToRefresh } from '@/components/mobile/PullToRefresh';

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
function daysBetween(a: string, b: string) {
  const [ya, ma, da] = a.split('-').map(Number);
  const [yb, mb, db] = b.split('-').map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86_400_000);
}

const dotColor: Record<InvoiceStatus | 'future', string> = {
  paid: 'var(--success)',
  open: 'var(--primary)',
  closed: 'var(--warning)',
  overdue: 'var(--destructive)',
  empty: '#636366',
  future: '#8e8e93',
};

export function InvoicesMobile({
  cards,
  card,
  list,
  selected,
  openMonth,
  today,
  transactions,
  select,
}: {
  cards: Account[];
  card: Account | undefined;
  list: Invoice[];
  selected: Invoice | undefined;
  openMonth: string;
  today: string;
  transactions: Transaction[] | undefined;
  select: (next: { cartao?: string; fatura?: string }) => void;
}) {
  const { openTransfer, openTransaction } = useTransactionDialog();
  const cat = useCategoryLookup();

  // Janela de 8 faturas: até 5 antes da aberta, a aberta e as futuras com parcelas
  const window = useMemo(() => {
    const i = list.findIndex((v) => v.month === openMonth);
    const start = Math.max(0, Math.min(i - 5, list.length - 8));
    return list.slice(start, start + 8);
  }, [list, openMonth]);

  const cats = useMemo(() => {
    const totals = new Map<string, { name: string; color: string; total: number }>();
    for (const t of transactions ?? []) {
      if (t.type !== 'expense') continue;
      const c = cat.get(t.category_id);
      const p = cat.parentOf(c) ?? c;
      const key = p?.id ?? 'none';
      const g = totals.get(key) ?? { name: p?.name ?? 'Sem categoria', color: cat.colorOf(p), total: 0 };
      g.total += t.amount;
      totals.set(key, g);
    }
    const sorted = [...totals.values()].sort((a, b) => b.total - a.total);
    if (sorted.length <= 4) return sorted;
    const rest = sorted.slice(3);
    return [...sorted.slice(0, 3), { name: `Outras ${rest.length}`, color: '#8e8e93', total: rest.reduce((s, r) => s + r.total, 0) }];
  }, [transactions, cat]);

  if (!card)
    return (
      <div>
        <MHeader title="Faturas" />
        <div className="text-muted-foreground flex flex-col items-center gap-3 py-16 text-sm">
          <CreditCard className="size-5" />
          Nenhum cartão de crédito cadastrado.
          <Link to="/contas" className="text-primary">
            Cadastrar um cartão em Contas
          </Link>
        </div>
      </div>
    );

  const limit = card.credit_limit != null ? Number(card.credit_limit) : null;
  const debt = Math.max(0, -card.projectedBalance);
  const max = Math.max(...window.map((v) => v.total), 1);
  const status = selected ? invoiceStatus(selected, today) : 'empty';
  const remaining = selected ? Math.max(0, selected.total - selected.paid) : 0;
  const prev = selected ? list.find((v) => v.month === shiftMonth(selected.month, -1)) : undefined;
  const isFuture = selected ? selected.month > openMonth : false;

  const statusText = (() => {
    if (!selected) return '';
    if (isFuture) return 'Futura · só parcelas';
    if (status === 'open') {
      const d = daysBetween(today, selected.closing);
      return `Aberta · fecha ${d <= 0 ? 'hoje' : d === 1 ? 'amanhã' : `em ${d} dias`}`;
    }
    if (status === 'closed') {
      const d = daysBetween(today, selected.due);
      return `Fechada · vence ${d <= 0 ? 'hoje' : d === 1 ? 'amanhã' : `em ${d} dias`}`;
    }
    if (status === 'overdue') return `Vencida há ${daysBetween(selected.due, today)} dias`;
    if (status === 'paid') return 'Paga';
    return 'Sem lançamentos';
  })();
  const statusTone =
    status === 'overdue' ? 'text-destructive' : status === 'closed' ? 'text-warning' : status === 'paid' ? 'text-success' : 'text-primary';

  const rows = [...(transactions ?? [])].sort((a, b) => b.date.localeCompare(a.date));
  const purchases = rows.filter((t) => t.type === 'expense').length;
  const catTotal = cats.reduce((s, c) => s + c.total, 0);

  return (
    <div>
      <PullToRefresh />
      <MHeader title="Faturas" />
      <MTabs
        className="mx-5 mb-4"
        value={card.id}
        onChange={(id) => select({ cartao: id })}
        options={cards.map((c) => ({
          value: c.id,
          label: (
            <>
              <Dot color={c.color} />
              {c.name}
            </>
          ),
        }))}
      />

      <div className="bg-card mx-4 mb-3 rounded-[22px] border p-5">
        <div className="text-muted-foreground flex justify-between text-xs">
          <span>
            fecha dia {card.closing_day} · vence dia {card.due_day}
          </span>
          {limit && <span>limite {fmt(limit)}</span>}
        </div>
        {limit ? (
          <>
            <MBar value={debt / limit} className="mt-2" color={debt > limit * 0.85 ? 'var(--warning)' : undefined} />
            <MNote className="mt-1.5">
              {Math.round((debt / limit) * 100)}% usado · disponível {fmt(limit - debt)} (inclui parcelas futuras)
            </MNote>
          </>
        ) : (
          <MNote className="mt-1.5">Dívida no cartão: {fmt(debt)} (limite não informado)</MNote>
        )}
      </div>

      {/* Seletor de fatura em gráfico */}
      <div className="bg-card mx-4 mb-3 rounded-[22px] border p-5">
        <div className="grid h-[118px] items-end gap-1" style={{ gridTemplateColumns: `repeat(${Math.max(window.length, 1)}, minmax(0, 1fr))` }}>
          {window.map((v) => {
            const future = v.month > openMonth;
            const sel = v.month === selected?.month;
            const st = future ? 'future' : invoiceStatus(v, today);
            const h = Math.max(4, Math.round((v.total / max) * 72));
            return (
              <button
                key={v.month}
                type="button"
                aria-label={`Fatura ${formatInvoice(v.month)}: ${fmt(v.total)}`}
                aria-pressed={sel}
                onClick={() => select({ fatura: v.month })}
                className="flex h-full flex-col items-center justify-end gap-1.5"
              >
                <span className={cn('money text-xs', sel ? 'text-foreground font-semibold' : 'text-muted-foreground')}>
                  {fmtK(v.total)}
                </span>
                <span
                  className={cn('w-full max-w-[26px] rounded-t-[3px]', future && !sel && 'border border-dashed border-[#636366]')}
                  style={{ height: future && !sel ? 14 : h, background: sel ? 'var(--primary)' : future ? 'transparent' : 'var(--muted)' }}
                />
                <span className={cn('text-xs', sel ? 'text-foreground font-semibold' : 'text-muted-foreground')}>
                  {monthAbbr(v.month)}
                </span>
                <span className="size-[5px] rounded-full" style={{ background: dotColor[st] }} />
              </button>
            );
          })}
        </div>
        <p className="mt-2.5 text-xs text-[#8e8e93]">Paga · aberta · fechada · futuras só com parcelas</p>
      </div>

      {selected && (
        <section className="bg-card mx-4 mb-3 rounded-[22px] border p-5">
          <div className="flex items-baseline justify-between">
            <p className="text-sm font-semibold">Fatura {invoiceLabel(selected.month)}</p>
            <span className={cn('text-[13px]', statusTone)}>{statusText}</span>
          </div>
          <p className="mt-2.5 text-[34px] leading-10 font-semibold tracking-[-0.02em]"><MMoney value={`R$ ${fmt(selected.total)}`} /></p>
          {prev && prev.total > 0 && (
            <MNote className="mt-1">
              {(() => {
                const d = selected.total / prev.total - 1;
                return `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(Math.round(d * 100))}% vs fatura de ${monthAbbr(prev.month)} (${fmt(prev.total)})`;
              })()}
            </MNote>
          )}

          <div className="mt-4 grid grid-cols-3 border-y">
            <Cell label="Fecha" value={ddmm(selected.closing)} />
            <Cell label="Vence" value={ddmm(selected.due)} className="border-l pl-3.5" />
            <Cell
              label={status === 'paid' ? 'Pago' : 'A pagar'}
              value={fmt(status === 'paid' ? selected.paid : remaining)}
              className={cn('border-l pl-3.5', status === 'paid' && '[&>p:last-child]:text-success')}
            />
          </div>

          {(selected.scheduled > 0 || selected.paid > 0) && <MNote className="mt-3">
            Pago R$ {fmt(selected.paid)} · Ainda a pagar R$ {fmt(remaining)}
            {selected.scheduled > 0 && ' · Já agendado R$ ' + fmt(selected.scheduled)}
          </MNote>}
          {remaining - selected.scheduled > 0.004 && !isFuture && (
            <MPrimaryButton
              className="mt-3.5 h-12"
              onClick={() =>
                openTransfer(undefined, {
                  toAccountId: card.id,
                  invoice: selected.month,
                  amount: Number((remaining - selected.scheduled).toFixed(2)),
                  description: `Fatura ${formatInvoice(selected.month)} — ${card.name}`,
                })
              }
            >
              Pagar R$ {fmt(remaining - selected.scheduled)}
            </MPrimaryButton>
          )}

          {cats.length > 0 && catTotal > 0 && (
            <div className="mt-5">
              <div className="flex h-2 gap-px overflow-hidden rounded-[2px]">
                {cats.map((k) => (
                  <div key={k.name} style={{ width: `${(k.total / catTotal) * 100}%`, background: k.color }} />
                ))}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
                {cats.map((k) => (
                  <div key={k.name} className="flex min-w-0 items-center gap-2 text-[13px]">
                    <Dot color={k.color} />
                    <span className="min-w-0 flex-1 truncate">{k.name}</span>
                    <span className="money text-[#aeaeb2]">{fmt(k.total)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      <div className="flex items-baseline justify-between px-5 pt-2 pb-2">
        <h2 className="text-muted-foreground text-[13px] font-medium">Lançamentos</h2>
        <span className="text-muted-foreground text-xs">
          {purchases} {purchases === 1 ? 'compra' : 'compras'}
        </span>
      </div>
      <MList>
      {rows.map((t) => {
        const c = cat.get(t.category_id);
        const income = t.type === 'income';
        const parcel = t.installment_total && t.installment_total > 1 ? ` · ${t.installment_number}/${t.installment_total}` : '';
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => openTransaction(t)}
            className="active:bg-muted flex min-h-14 w-full items-center gap-3 border-t px-5 py-2 text-left"
          >
            <div className="w-[34px] shrink-0">
              <p className="money text-sm font-medium">{t.date.slice(8, 10)}</p>
              <p className="text-muted-foreground text-xs">{monthAbbr(t.date.slice(0, 7))}</p>
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-medium">{t.description || c?.name}</p>
              <p className="text-muted-foreground flex items-center gap-1.5 truncate text-xs">
                <Dot color={cat.colorOf(c)} className="size-1.5" />
                {c?.name}
                {parcel}
              </p>
            </div>
            <p className={cn('money text-[15px] font-medium whitespace-nowrap', income && 'text-success')}>
              {income ? '+' : ''}
              {fmt(t.amount)}
            </p>
          </button>
        );
      })}
      {rows.length === 0 && <MNote className="border-t px-5 py-6 text-center text-sm">Nenhum lançamento nesta fatura.</MNote>}
      </MList>
    </div>
  );
}

function Cell({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className={cn('py-2.5', className)}>
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="money mt-0.5 text-sm font-medium">{value}</p>
    </div>
  );
}

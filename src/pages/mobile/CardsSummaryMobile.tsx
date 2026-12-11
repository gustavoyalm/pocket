import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Dot, MBar, MHeader, MNote, MTabs, MTitle, fmt, fmtK, invoiceLabel, monthAbbr } from '@/components/mobile/m';
import { projectMonths, useCardSummary, type InstallmentPurchase } from '@/lib/cardSummary';
import { monthDiff } from '@/lib/dates';
import { cn } from '@/lib/utils';

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Resumo de faturas no celular: números em grade, um bloco por cartão, próximas faturas e parcelamentos. */
export function CardsSummaryMobile() {
  const { cards, data, isLoading, error } = useCardSummary();
  const [filter, setFilter] = useState('all');
  const selected = useMemo(() => new Set(filter === 'all' ? cards.map((c) => c.id) : [filter]), [filter, cards]);

  const header = <MHeader title="Resumo de faturas" back="/mais" />;
  if (isLoading)
    return (
      <div>
        {header}
        <div className="bg-muted mx-4 h-80 animate-pulse rounded-[22px]" />
      </div>
    );
  if (error) return <div>{header}<p className="text-destructive p-5 text-sm">Erro ao carregar: {error.message}</p></div>;
  if (!cards.length || !data)
    return (
      <div>
        {header}
        <MNote className="p-5 text-sm">
          Nenhum cartão cadastrado. <Link to="/contas" className="text-primary">Ir para Contas</Link>
        </MNote>
      </div>
    );

  const infos = [...data.cardInfo.values()].filter((c) => selected.has(c.account.id));
  const purchases = data.purchases.filter((p) => selected.has(p.accountId));
  const active = purchases.filter((p) => p.remaining.length > 0);
  const invoiceOf = (accountId: string, month: string) =>
    data.invoices.find((i) => i.accountId === accountId && i.month === month);

  const toPay = infos.reduce((s, c) => {
    const inv = invoiceOf(c.account.id, c.current);
    return s + Math.max(0, (inv?.total ?? 0) - (inv?.paid ?? 0));
  }, 0);
  const nextDue = infos.map((c) => c.currentDue).sort()[0];
  const openInfos = infos.filter((c) => c.open !== c.current);
  const open = openInfos.reduce((s, c) => s + Math.max(0, invoiceOf(c.account.id, c.open)?.total ?? 0), 0);
  const debt = infos.reduce((s, c) => s + c.debt, 0);
  const limit = infos.reduce((s, c) => s + (c.limit ?? 0), 0);
  const currentByCard = new Map(infos.map((c) => [c.account.id, c.current]));
  const perMonth = active.reduce((s, p) => s + (p.current?.amount ?? 0), 0);
  const committed = active.reduce(
    (s, p) => s + p.remaining.filter((r) => r.invoice > (currentByCard.get(p.accountId) ?? '')).reduce((a, r) => a + r.amount, 0),
    0,
  );
  const freeAt = active.map((p) => p.endInvoice).sort().at(-1);
  const firstCurrent = infos.map((c) => c.current).sort()[0];
  const projection = projectMonths(data, selected, 8);
  const maxProj = Math.max(...projection.map((m) => m.total), 1);
  const names = new Map(cards.map((c) => [c.id, c.name]));

  // Composição das faturas atuais
  const parts = { cash: 0, newInst: 0, oldInst: 0, count: 0 };
  for (const t of data.transactions) {
    if (!t.invoice_month || currentByCard.get(t.account_id) !== t.invoice_month.slice(0, 7) || t.type !== 'expense') continue;
    parts.count++;
    if ((t.installment_total ?? 0) < 2) parts.cash += t.amount;
    else if (t.installment_number === 1) parts.newInst += t.amount;
    else parts.oldInst += t.amount;
  }
  const gross = parts.cash + parts.newInst + parts.oldInst;

  return (
    <div>
      {header}
      <MTabs
        className="mx-5 mb-4"
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: 'Todos' },
          ...cards.map((c) => ({
            value: c.id,
            label: (
              <>
                <Dot color={c.color} />
                {c.name}
              </>
            ),
          })),
        ]}
      />

      <div className="bg-card mx-4 mb-3 grid grid-cols-2 rounded-[22px] border px-5 [&>*:nth-last-child(-n+2)]:border-b-0">
        <Kpi label="Faturas a pagar" value={fmt(toPay)} note={nextDue ? `próx. vence ${ddmm(nextDue)}` : undefined} />
        <Kpi label="Em aberto" value={openInfos.length ? fmt(open) : '—'} note="recebendo compras de hoje" right />
        <Kpi label="Dívida nos cartões" value={fmt(debt)} note={limit > 0 ? `${Math.round((debt / limit) * 100)}% do limite total` : 'tudo lançado e não pago'} />
        <Kpi
          label="Limite disponível"
          value={limit > 0 ? fmt(limit - debt) : '—'}
          note={limit > 0 ? <MBar value={(limit - debt) / limit} className="mt-2" /> : 'limite não informado'}
          right
          tone={limit > 0 && limit - debt < limit * 0.15 ? 'text-destructive' : undefined}
        />
        <Kpi label="Comprometido em parcelas" value={fmt(committed)} note={`${fmt(perMonth)}/mês · ${plural(active.length, 'compra', 'compras')}`} />
        <Kpi
          label="Livre de parcelas"
          value={freeAt ? invoiceLabel(freeAt) : '—'}
          note={freeAt && firstCurrent ? `daqui a ${plural(monthDiff(firstCurrent, freeAt), 'fatura', 'faturas')}` : 'nenhum parcelamento'}
          right
        />
      </div>

      {/* Por cartão */}
      <section className="bg-card mx-4 mb-3 rounded-[22px] border px-5 pt-5 pb-2">
        <MTitle>Por cartão</MTitle>
        {infos.map((c) => {
          const inv = invoiceOf(c.account.id, c.current);
          const total = Math.max(0, inv?.total ?? 0);
          const cardActive = active.filter((p) => p.accountId === c.account.id);
          const cardPer = cardActive.reduce((s, p) => s + (p.current?.amount ?? 0), 0);
          const cardEnd = cardActive.map((p) => p.endInvoice).sort().at(-1);
          // A fatura a pagar já fechou quando não é mais a que recebe as compras de hoje
          const isClosed = c.open !== c.current;
          return (
            <div key={c.account.id} className="border-b py-3.5 last:border-b-0">
              <div className="flex items-baseline gap-2">
                <Dot color={c.account.color} className="translate-y-[-1px]" />
                <span className="flex-1 truncate text-[15px] font-medium">{c.account.name}</span>
                <span className="money text-[15px] font-semibold">{fmt(total)}</span>
              </div>
              <p className="text-muted-foreground mt-1 pl-4 text-xs leading-[17px]">
                <span className={cn(isClosed && 'text-warning')}>
                  fatura {invoiceLabel(c.current)}
                  {isClosed ? ' fechada' : ''} · vence {ddmm(c.currentDue)}
                </span>
                {cardPer > 0 && cardEnd && ` · parcelas ${fmt(cardPer)}/mês até ${invoiceLabel(cardEnd)}`}
              </p>
              {c.limit ? (
                <div className="mt-2.5 flex items-center gap-3 pl-4">
                  <MBar value={c.debt / c.limit} className="flex-1" />
                  <span className="text-muted-foreground text-xs">
                    {Math.round((c.debt / c.limit) * 100)}% de {c.limit.toLocaleString('pt-BR')}
                  </span>
                </div>
              ) : null}
            </div>
          );
        })}
      </section>

      {/* Próximas faturas */}
      <section className="bg-card mx-4 mb-3 rounded-[22px] border p-5">
        <MTitle right={<span className="text-muted-foreground text-xs">{filter === 'all' ? `${plural(cards.length, 'cartão', 'cartões')}` : names.get(filter)}</span>}>
          Próximas faturas
        </MTitle>
        <div className="text-muted-foreground mt-2 flex gap-4 text-xs">
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-[2px] bg-primary" /> parcelas
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-[2px] bg-input" /> à vista já lançado
          </span>
        </div>
        <div className="mt-4 grid h-[150px] grid-cols-8 items-end gap-1.5 border-b border-[var(--input)]">
          {projection.map((m) => {
            const inst = m.installments + m.estimated;
            return (
              <div key={m.month} className="flex h-full flex-col items-center justify-end">
                <span className="text-muted-foreground mb-1 text-[11px]">{m.total > 0 ? fmtK(m.total) : '—'}</span>
                {m.other > 0 && <div className="w-full rounded-t-[3px] bg-input" style={{ height: (m.other / maxProj) * 120 }} />}
                {inst > 0 && (
                  <div className={cn('w-full bg-primary', m.other <= 0 && 'rounded-t-[3px]')} style={{ height: (inst / maxProj) * 120 }} />
                )}
              </div>
            );
          })}
        </div>
        <div className="mt-1.5 grid grid-cols-8 gap-1.5">
          {projection.map((m) => (
            <span key={m.month} className="text-muted-foreground text-center text-[11px]">
              {monthAbbr(m.month)}
            </span>
          ))}
        </div>
        <MNote className="mt-2.5">Faturas futuras mostram só o que já está lançado. Novas compras ainda entram.</MNote>
      </section>

      {/* Parcelamentos ativos */}
      <section className="bg-card mx-4 mb-3 rounded-[22px] border px-5 pt-5 pb-2">
        <MTitle right={<span className="money text-sm font-semibold">{fmt(perMonth)}/mês</span>}>Parcelamentos ativos</MTitle>
        {active.length === 0 && <MNote className="py-4">Nenhum parcelamento ativo.</MNote>}
        {active.map((p) => (
          <Installment key={p.key} p={p} card={filter === 'all' ? names.get(p.accountId) : undefined} />
        ))}
      </section>

      {/* Composição */}
      <section className="bg-card mx-4 mb-3 rounded-[22px] border p-5">
        <MTitle>Do que são feitas as faturas atuais</MTitle>
        <MNote className="mt-1">
          {fmt(gross)} em {plural(parts.count, 'lançamento', 'lançamentos')}
        </MNote>
        {gross > 0 && (
          <div className="mt-3.5 flex h-2 gap-px overflow-hidden rounded-[2px]">
            <div className="bg-input" style={{ width: `${(parts.cash / gross) * 100}%` }} />
            <div className="bg-primary" style={{ width: `${(parts.oldInst / gross) * 100}%` }} />
            <div className="bg-primary/45" style={{ width: `${(parts.newInst / gross) * 100}%` }} />
          </div>
        )}
        {[
          { label: 'Compras à vista', v: parts.cash, c: 'var(--input)' },
          { label: 'Parcelas de compras antigas', v: parts.oldInst, c: 'var(--primary)' },
          { label: 'Parcelamentos novos', v: parts.newInst, c: 'color-mix(in srgb, var(--primary) 45%, transparent)' },
        ].map((r) => (
          <div key={r.label} className="mt-2.5 grid grid-cols-[minmax(0,1fr)_90px_44px] items-center gap-2 text-sm">
            <span className="flex min-w-0 items-center gap-2">
              <span className="size-2 shrink-0 rounded-[2px]" style={{ background: r.c }} />
              <span className="truncate">{r.label}</span>
            </span>
            <span className="money text-right">{fmt(r.v)}</span>
            <span className="money text-muted-foreground text-right">{gross > 0 ? Math.round((r.v / gross) * 100) : 0}%</span>
          </div>
        ))}
      </section>
    </div>
  );
}

function Kpi({
  label,
  value,
  note,
  right,
  tone,
}: {
  label: string;
  value: string;
  note?: React.ReactNode;
  right?: boolean;
  tone?: string;
}) {
  return (
    <div className={cn('min-w-0 border-b py-3.5', right ? 'border-l pl-3.5' : 'pr-3.5')}>
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className={cn('money mt-0.5 text-[20px] font-semibold', tone)}>{value}</p>
      {note && <div className="text-muted-foreground mt-0.5 text-xs leading-[17px]">{note}</div>}
    </div>
  );
}

function Installment({ p, card }: { p: InstallmentPurchase; card?: string }) {
  const paid = p.total - p.remaining.length;
  return (
    <div className="border-b py-3.5 last:border-b-0">
      <div className="flex items-baseline justify-between gap-3">
        <span className="truncate text-[15px] font-medium">{p.description}</span>
        <span className="money text-[15px] font-semibold">{fmt(p.amount)}</span>
      </div>
      <div className="mt-2 flex gap-[3px]">
        {Array.from({ length: Math.min(p.total, 24) }, (_, i) => (
          <span key={i} className={cn('h-1 flex-1 rounded-full', i < paid ? 'bg-primary' : 'bg-muted')} />
        ))}
      </div>
      <MNote className="mt-2">
        {card ? `${card} · ` : ''}
        {paid} de {p.total} pagas · falta {fmt(p.remainingValue)} · termina {invoiceLabel(p.endInvoice)}
        {p.estimated ? ' · estimado' : ''}
      </MNote>
    </div>
  );
}

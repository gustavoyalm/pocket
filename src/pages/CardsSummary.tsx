import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CategoryMark } from '@/components/CategoryMark';
import { PageHeader } from '@/components/PageHeader';
import { useTransactionDialog } from '@/components/TransactionDialog';
import { Table, Td, Th, THead, Tr } from '@/components/ui/table';
import { formatInvoice } from '@/lib/cards';
import { projectMonths, useCardSummary, type InstallmentPurchase } from '@/lib/cardSummary';
import { useCategoryLookup } from '@/lib/categories';
import { monthDiff, todayISO } from '@/lib/dates';
import { formatCompact } from '@/lib/reports';
import { cn, formatMoney } from '@/lib/utils';
import { useIsMobile } from '@/lib/useMediaQuery';
import { CardsSummaryMobile } from './mobile/CardsSummaryMobile';

const KNOWN = 'var(--chart-expense)';
const OTHER = 'var(--chart-income)';
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const daysUntil = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  const [ty, tm, td] = todayISO().split('-').map(Number);
  return Math.round((new Date(y, m - 1, d).getTime() - new Date(ty, tm - 1, td).getTime()) / 86_400_000);
};
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Resumo de faturas: tudo o que ajuda a analisar os cartões — fatura atual e aberta, limite,
 * parcelamentos ativos (quantas parcelas faltam, quanto falta pagar, quando acabam) e a projeção das
 * próximas faturas com o que já está comprometido.
 */
export default function CardsSummary() {
  return useIsMobile() ? <CardsSummaryMobile /> : <CardsSummaryDesktop />;
}

function CardsSummaryDesktop() {
  const { cards, data, isLoading, error } = useCardSummary();
  const [cardFilter, setCardFilter] = useState<string>('all');
  const selected = useMemo(
    () => new Set(cardFilter === 'all' ? cards.map((c) => c.id) : [cardFilter]),
    [cardFilter, cards],
  );

  if (isLoading) return <div className="bg-muted/50 h-96 animate-pulse rounded-lg border" />;
  if (error) return <p className="text-destructive text-sm">Erro ao carregar: {error.message}</p>;
  if (!cards.length || !data)
    return (
      <div className="text-muted-foreground rounded-lg border border-dashed px-4 py-16 text-center text-sm">
        Nenhum cartão cadastrado.{' '}
        <Link to="/contas" className="text-foreground font-medium underline-offset-4 hover:underline">
          Ir para Contas
        </Link>
      </div>
    );

  const infos = [...data.cardInfo.values()].filter((c) => selected.has(c.account.id));
  const purchases = data.purchases.filter((p) => selected.has(p.accountId));
  const active = purchases.filter((p) => p.remaining.length > 0);
  const invoiceOf = (accountId: string, month: string) =>
    data.invoices.find((i) => i.accountId === accountId && i.month === month);
  const projection = projectMonths(data, selected, 12);

  return (
    <div className="space-y-4">
      <PageHeader title="Resumo de faturas">
        <div className="inline-flex flex-wrap gap-0.5">
          {[{ id: 'all', name: 'Todos os cartões', color: null as string | null }, ...cards].map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={cardFilter === c.id}
              onClick={() => setCardFilter(c.id)}
              className={cn(
                'text-muted-foreground flex items-center gap-1.5 rounded-sm px-2.5 py-1 text-xs font-medium transition-colors',
                cardFilter === c.id && 'bg-primary/10 text-primary',
              )}
            >
              {c.color && <span className="size-2 rounded-full" style={{ backgroundColor: c.color }} />}
              {c.name}
            </button>
          ))}
        </div>
      </PageHeader>

      <Kpis data={data} infos={infos} active={active} purchases={purchases} invoiceOf={invoiceOf} />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[repeat(auto-fill,minmax(320px,1fr))]">
        {infos.map((c) => (
          <CardPanel key={c.account.id} info={c} purchases={purchases} invoiceOf={invoiceOf} />
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <ProjectionChart projection={projection} />
        <EndingSoon active={active} />
      </div>

      <ActiveInstallments
        active={active}
        names={new Map(cards.map((c) => [c.id, c.name]))}
        showCard={selected.size > 1}
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <CurrentComposition data={data} infos={infos} />
        <ByCategory active={active} />
        <Heaviest active={active} />
      </div>
    </div>
  );
}

type Data = NonNullable<ReturnType<typeof useCardSummary>['data']>;
type Info = Data['cardInfo'] extends Map<string, infer I> ? I : never;
type InvoiceOf = (accountId: string, month: string) => Data['invoices'][number] | undefined;

function Kpis({
  infos,
  active,
  purchases,
  invoiceOf,
}: {
  data: Data;
  infos: Info[];
  active: InstallmentPurchase[];
  purchases: InstallmentPurchase[];
  invoiceOf: InvoiceOf;
}) {
  const current = infos.reduce(
    (s, c) => {
      const inv = invoiceOf(c.account.id, c.current);
      return { total: s.total + Math.max(0, inv?.total ?? 0), paid: s.paid + (inv?.paid ?? 0) };
    },
    { total: 0, paid: 0 },
  );
  const nextDue = infos.map((c) => c.currentDue).sort()[0];
  const openInfos = infos.filter((c) => c.open !== c.current);
  const open = openInfos.reduce((s, c) => s + Math.max(0, invoiceOf(c.account.id, c.open)?.total ?? 0), 0);
  const openClosing = openInfos.map((c) => c.openClosing).sort()[0];
  const perMonth = active.reduce((s, p) => s + (p.current?.amount ?? 0), 0);
  const currentByCard = new Map(infos.map((c) => [c.account.id, c.current]));
  const future = active.reduce(
    (s, p) =>
      s +
      p.remaining.filter((r) => r.invoice > (currentByCard.get(p.accountId) ?? '')).reduce((a, r) => a + r.amount, 0),
    0,
  );
  const estimatedFuture = active.reduce(
    (s, p) => s + p.remaining.filter((r) => r.estimated).reduce((a, r) => a + r.amount, 0),
    0,
  );
  const debt = infos.reduce((s, c) => s + c.debt, 0);
  const limits = infos.filter((c) => c.limit);
  const limit = limits.reduce((s, c) => s + (c.limit ?? 0), 0);
  const freeAt = active
    .map((p) => p.endInvoice)
    .sort()
    .at(-1);
  const fresh = purchases.filter((p) => p.isNew);
  const freshValue = fresh.reduce((s, p) => s + p.purchaseValue, 0);
  const avgParcel = active.length ? perMonth / active.length : 0;

  const cells: { label: string; value: string; note: ReactNode; className?: string; title?: string }[] = [
    {
      label: 'Fatura atual',
      value: formatMoney(current.total),
      note: nextDue
        ? `vence ${ddmm(nextDue)} (${daysUntil(nextDue) >= 0 ? `em ${plural(daysUntil(nextDue), 'dia', 'dias')}` : 'vencida'})${current.paid > 0 ? ` · pago ${formatMoney(current.paid)}` : ''}`
        : null,
      title: 'A fatura a pagar agora de cada cartão: a primeira que ainda tem valor em aberto.',
    },
    {
      label: 'Fatura aberta',
      value: openInfos.length ? formatMoney(open) : '—',
      note: openClosing ? `fecha ${ddmm(openClosing)} · recebendo as compras de hoje` : 'mesma da fatura atual',
      title: 'A fatura que está recebendo as compras de hoje (vence no mês seguinte).',
    },
    {
      label: 'Parcelamentos ativos',
      value: String(active.length),
      note: `${formatMoney(perMonth)} por mês · média ${formatMoney(avgParcel)}`,
      title:
        'Compras parceladas que ainda têm parcela da fatura atual em diante. Por mês: soma das parcelas da fatura atual.',
    },
    {
      label: 'Comprometido em parcelas',
      value: formatMoney(future),
      note:
        estimatedFuture > 0
          ? `depois da fatura atual · ${formatMoney(estimatedFuture)} estimado`
          : 'depois da fatura atual',
      title:
        'Parcelas que ainda vão cair nas próximas faturas. Estimado: parcelas que o banco ainda não mandou (mesmo valor, uma por mês).',
    },
    {
      label: 'Dívida nos cartões',
      value: formatMoney(debt),
      note:
        limit > 0
          ? `${Math.round((debt / limit) * 100)}% do limite de ${formatMoney(limit)}`
          : 'tudo lançado e não pago',
      title: 'Tudo já lançado nos cartões e ainda não pago, incluindo parcelas futuras.',
    },
    {
      label: 'Limite disponível',
      value: limit > 0 ? formatMoney(limit - debt) : '—',
      note: limit > 0 ? <LimitBar used={debt} limit={limit} /> : 'limite não informado',
      className: limit > 0 && limit - debt < limit * 0.15 ? 'text-destructive' : '',
    },
    {
      label: 'Livre de parcelas em',
      value: freeAt ? formatInvoice(freeAt) : '—',
      note: freeAt
        ? `daqui a ${plural(monthDiff(infos.map((c) => c.current).sort()[0], freeAt), 'fatura', 'faturas')}`
        : 'nenhum parcelamento ativo',
      title: 'Fatura da última parcela dos parcelamentos ativos (sem novas compras parceladas).',
    },
    {
      label: 'Parcelamentos novos',
      value: String(fresh.length),
      note: fresh.length
        ? `${formatMoney(freshValue)} em compras · 1ª parcela agora`
        : 'nenhum na fatura atual ou aberta',
      title: 'Compras parceladas com a 1ª parcela na fatura atual ou na aberta.',
    },
  ];

  return (
    <div className="bg-border grid grid-cols-2 gap-px overflow-hidden rounded-lg border lg:grid-cols-4">
      {cells.map((c) => (
        <div key={c.label} className="bg-card px-4 py-3" title={c.title}>
          <p className="eyebrow">{c.label}</p>
          <p className={cn('money mt-0.5 text-lg font-semibold', c.className)}>{c.value}</p>
          <div className="money text-muted-foreground min-h-4 text-[11px]">{c.note}</div>
        </div>
      ))}
    </div>
  );
}

function LimitBar({ used, limit }: { used: number; limit: number }) {
  const pct = Math.min(1, used / limit);
  return (
    <div className="flex items-center gap-2">
      <div className="bg-muted h-1.5 flex-1 overflow-hidden rounded-full">
        <div
          className={cn(
            'h-full rounded-full',
            pct > 0.85 ? 'bg-destructive' : pct > 0.6 ? 'bg-muted-foreground' : 'bg-primary',
          )}
          style={{ width: `${pct * 100}%` }}
        />
      </div>
      <span>{Math.round(pct * 100)}% usado</span>
    </div>
  );
}

/** Um card por cartão: fatura atual e aberta, limite, parcelamentos. */
function CardPanel({
  info,
  purchases,
  invoiceOf,
}: {
  info: Info;
  purchases: InstallmentPurchase[];
  invoiceOf: InvoiceOf;
}) {
  const a = info.account;
  const cur = invoiceOf(a.id, info.current);
  const open = info.open !== info.current ? invoiceOf(a.id, info.open) : undefined;
  const mine = purchases.filter((p) => p.accountId === a.id && p.remaining.length > 0);
  const perMonth = mine.reduce((s, p) => s + (p.current?.amount ?? 0), 0);
  const curTotal = Math.max(0, cur?.total ?? 0);
  const left = curTotal - (cur?.paid ?? 0);
  const freeAt = mine
    .map((p) => p.endInvoice)
    .sort()
    .at(-1);
  const due = daysUntil(info.currentDue);

  return (
    <section className="bg-card space-y-3 rounded-lg border p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-medium">
          <span className="size-2.5 rounded-full" style={{ backgroundColor: a.color ?? '#71717a' }} />
          {a.name}
        </h2>
        <Link
          to={`/faturas?cartao=${a.id}&fatura=${info.current}`}
          className="text-muted-foreground hover:text-foreground text-xs underline-offset-4 hover:underline"
        >
          Ver fatura
        </Link>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <p className="text-muted-foreground text-[11px]">Fatura {formatInvoice(info.current)}</p>
          <p className="money text-base font-semibold">{formatMoney(curTotal)}</p>
          <p
            className={cn('money text-[11px]', due < 0 && left > 0.004 ? 'text-destructive' : 'text-muted-foreground')}
          >
            {left <= 0.004
              ? 'paga'
              : `vence ${ddmm(info.currentDue)}${due >= 0 ? ` · ${plural(due, 'dia', 'dias')}` : ' · vencida'}`}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground text-[11px]">Aberta {formatInvoice(info.open)}</p>
          <p className="money text-base font-semibold">{open ? formatMoney(Math.max(0, open.total)) : '—'}</p>
          <p className="money text-muted-foreground text-[11px]">fecha {ddmm(info.openClosing)}</p>
        </div>
      </div>
      {info.limit ? (
        <div className="space-y-1">
          <div className="money text-muted-foreground flex justify-between text-[11px]">
            <span>Limite {formatMoney(info.limit)}</span>
            <span>disponível {formatMoney(info.limit - info.debt)}</span>
          </div>
          <LimitBar used={info.debt} limit={info.limit} />
        </div>
      ) : (
        <p className="text-muted-foreground text-[11px]">
          Dívida no cartão: {formatMoney(info.debt)} (limite não informado)
        </p>
      )}
      <dl className="money grid grid-cols-3 gap-2 border-t pt-3 text-[11px]">
        <div>
          <dt className="text-muted-foreground">Parcelamentos</dt>
          <dd className="text-sm font-medium">{mine.length}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Parcelas/mês</dt>
          <dd className="text-sm font-medium">{formatMoney(perMonth)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Sem parcelas em</dt>
          <dd className="text-sm font-medium">{freeAt ? formatInvoice(freeAt) : '—'}</dd>
        </div>
      </dl>
    </section>
  );
}

function ProjectionChart({ projection }: { projection: ReturnType<typeof projectMonths> }) {
  const points = projection.map((p) => ({ ...p, label: formatInvoice(p.month) }));
  return (
    <section className="bg-card min-w-0 rounded-lg border p-4">
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        <h2 className="mr-auto text-sm font-medium">Próximas faturas</h2>
        <Legend color={KNOWN}>parcelas</Legend>
        <Legend color={KNOWN} faded>
          parcelas estimadas
        </Legend>
        <Legend color={OTHER}>à vista e outros</Legend>
      </div>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={points} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap="25%">
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={{ stroke: 'var(--border)' }}
              tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
            />
            <YAxis
              tickFormatter={formatCompact}
              tickLine={false}
              axisLine={false}
              width={48}
              tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
            />
            <Tooltip
              isAnimationActive={false}
              cursor={{ fill: 'var(--accent)', opacity: 0.6 }}
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as (typeof points)[number] | undefined;
                if (!active || !p) return null;
                return (
                  <div className="bg-popover text-popover-foreground money space-y-0.5 rounded-md border px-3 py-2 text-xs shadow-md">
                    <p className="font-medium">Fatura {p.label}</p>
                    <p className="flex justify-between gap-4">
                      <span className="text-muted-foreground">Parcelas</span>
                      {formatMoney(p.installments)}
                    </p>
                    {p.estimated > 0 && (
                      <p className="flex justify-between gap-4">
                        <span className="text-muted-foreground">Parcelas estimadas</span>
                        {formatMoney(p.estimated)}
                      </p>
                    )}
                    <p className="flex justify-between gap-4">
                      <span className="text-muted-foreground">À vista e outros</span>
                      {formatMoney(p.other)}
                    </p>
                    <p className="flex justify-between gap-4 border-t pt-0.5 font-medium">
                      <span>Total</span>
                      {formatMoney(p.total)}
                    </p>
                  </div>
                );
              }}
            />
            <Bar dataKey="installments" stackId="a" fill={KNOWN} isAnimationActive={false} maxBarSize={36} />
            <Bar
              dataKey="estimated"
              stackId="a"
              fill={KNOWN}
              fillOpacity={0.4}
              isAnimationActive={false}
              maxBarSize={36}
            />
            <Bar
              dataKey="other"
              stackId="a"
              fill={OTHER}
              radius={[3, 3, 0, 0]}
              isAnimationActive={false}
              maxBarSize={36}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="text-muted-foreground mt-1 text-[11px]">
        Faturas futuras mostram só o que já está lançado ou previsto em parcelas; novas compras ainda vão entrar.
      </p>
    </section>
  );
}

function Legend({ color, faded, children }: { color: string; faded?: boolean; children: ReactNode }) {
  return (
    <span className="text-muted-foreground inline-flex items-center gap-1.5">
      <span className="size-2.5 rounded-[2px]" style={{ backgroundColor: color, opacity: faded ? 0.4 : 1 }} />
      {children}
    </span>
  );
}

/** Quando os parcelamentos acabam e quanto "libera" por mês. */
function EndingSoon({ active }: { active: InstallmentPurchase[] }) {
  const byEnd = new Map<string, InstallmentPurchase[]>();
  for (const p of active) byEnd.set(p.endInvoice, [...(byEnd.get(p.endInvoice) ?? []), p]);
  const rows = [...byEnd.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  return (
    <section className="bg-card flex min-w-0 flex-col rounded-lg border p-4">
      <h2 className="text-sm font-medium">Quando as parcelas acabam</h2>
      <p className="text-muted-foreground text-[11px]">
        Depois da última parcela, a fatura seguinte fica mais leve nesse valor.
      </p>
      {rows.length === 0 ? (
        <p className="text-muted-foreground py-10 text-center text-sm">Nenhum parcelamento ativo.</p>
      ) : (
        <ul className="-mx-2 mt-2 max-h-72 divide-y overflow-y-auto">
          {rows.map(([month, list]) => {
            const relief = list.reduce((s, p) => s + p.amount, 0);
            return (
              <li key={month} className="px-2 py-1.5">
                <div className="flex items-baseline justify-between gap-2 text-[13px]">
                  <span className="font-medium">Última em {formatInvoice(month)}</span>
                  <span className="money text-success font-medium">−{formatMoney(relief)}/mês</span>
                </div>
                <p
                  className="text-muted-foreground truncate text-[11px]"
                  title={list.map((p) => p.description).join(', ')}
                >
                  {plural(list.length, 'parcelamento', 'parcelamentos')}: {list.map((p) => p.description).join(', ')}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

type SortKey = 'description' | 'card' | 'progress' | 'amount' | 'left' | 'remainingValue' | 'purchaseValue' | 'end';

function ActiveInstallments({
  active,
  names,
  showCard,
}: {
  active: InstallmentPurchase[];
  names: Map<string, string>;
  showCard: boolean;
}) {
  const lookup = useCategoryLookup();
  const { openTransaction } = useTransactionDialog();
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'remainingValue', dir: 'desc' });
  const value = (p: InstallmentPurchase, key: SortKey): number | string => {
    switch (key) {
      case 'description':
        return p.description;
      case 'card':
        return names.get(p.accountId) ?? '';
      case 'progress':
        return (p.current?.n ?? p.total) / p.total;
      case 'amount':
        return p.amount;
      case 'left':
        return p.remaining.length;
      case 'remainingValue':
        return p.remainingValue;
      case 'purchaseValue':
        return p.purchaseValue;
      case 'end':
        return p.endInvoice;
    }
  };
  const rows = [...active].sort((a, b) => {
    const va = value(a, sort.key);
    const vb = value(b, sort.key);
    const c =
      typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'pt-BR');
    return (sort.dir === 'asc' ? c : -c) || b.remainingValue - a.remainingValue;
  });
  const th = (key: SortKey) => ({
    sorted: sort.key === key ? sort.dir : null,
    onSort: () =>
      setSort((s) =>
        s.key === key
          ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' }
          : { key, dir: key === 'description' || key === 'card' || key === 'end' ? 'asc' : 'desc' },
      ),
  });
  const totals = {
    perMonth: rows.reduce((s, p) => s + (p.current?.amount ?? 0), 0),
    left: rows.reduce((s, p) => s + p.remainingValue, 0),
    purchases: rows.reduce((s, p) => s + p.purchaseValue, 0),
  };

  return (
    <section className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-sm font-medium">Parcelamentos ativos</h2>
        <span className="text-muted-foreground text-xs">
          {plural(rows.length, 'compra', 'compras')} · da fatura atual em diante · clique para abrir a parcela
        </span>
      </div>
      {rows.length === 0 ? (
        <div className="text-muted-foreground rounded-lg border border-dashed py-10 text-center text-sm">
          Nenhum parcelamento ativo.
        </div>
      ) : (
        <Table>
          <THead>
            <tr>
              <Th {...th('description')}>Compra</Th>
              {showCard && (
                <Th className="hidden w-40 min-w-40 md:table-cell" {...th('card')}>
                  Cartão
                </Th>
              )}
              <Th className="w-40 min-w-40" {...th('progress')}>
                Parcela
              </Th>
              <Th className="w-28 min-w-28 text-right" {...th('amount')}>
                Valor/mês
              </Th>
              <Th className="w-20 min-w-20 text-right" {...th('left')}>
                Faltam
              </Th>
              <Th className="w-32 min-w-32 text-right" {...th('remainingValue')}>
                Falta pagar
              </Th>
              <Th className="hidden w-32 min-w-32 text-right lg:table-cell" {...th('purchaseValue')}>
                Total da compra
              </Th>
              <Th className="w-24 min-w-24 text-right" {...th('end')}>
                Termina
              </Th>
            </tr>
          </THead>
          <tbody>
            {rows.map((p) => {
              const cat = lookup.get(p.categoryId);
              const n = p.current?.n ?? p.total;
              const parcel = p.current?.transaction;
              return (
                <Tr key={p.key} onClick={parcel ? () => openTransaction(parcel) : undefined}>
                  <Td className="w-full max-w-0">
                    <span className="flex items-center gap-2 overflow-hidden">
                      <CategoryMark icon={lookup.iconOf(cat)} color={lookup.colorOf(cat)} />
                      <span className="truncate">{p.description}</span>
                      {p.isNew && (
                        <span className="bg-primary/10 text-primary shrink-0 rounded px-1 text-[10px] font-medium">
                          nova
                        </span>
                      )}
                      {p.estimated && (
                        <span
                          className="text-muted-foreground shrink-0 rounded border px-1 text-[10px]"
                          title="O banco ainda não mandou todas as parcelas: as que faltam foram estimadas com o mesmo valor"
                        >
                          estimada
                        </span>
                      )}
                      <span className="text-muted-foreground hidden truncate text-xs xl:inline">
                        comprada em {formatInvoice(p.purchaseMonth)}
                      </span>
                    </span>
                  </Td>
                  {showCard && (
                    <Td className="text-muted-foreground hidden max-w-0 truncate md:table-cell">
                      {names.get(p.accountId)}
                    </Td>
                  )}
                  <Td>
                    <div className="flex items-center gap-2">
                      <span className="money w-12 text-xs">
                        {n}/{p.total}
                      </span>
                      <div className="bg-muted h-1.5 flex-1 overflow-hidden rounded-full" aria-hidden>
                        <div className="bg-primary h-full rounded-full" style={{ width: `${(n / p.total) * 100}%` }} />
                      </div>
                    </div>
                  </Td>
                  <Td className="money text-right">{formatMoney(p.current?.amount ?? p.amount)}</Td>
                  <Td className="money text-right">{p.remaining.length}×</Td>
                  <Td className="money text-right font-medium">{formatMoney(p.remainingValue)}</Td>
                  <Td className="money text-muted-foreground hidden text-right lg:table-cell">
                    {formatMoney(p.purchaseValue)}
                  </Td>
                  <Td className="money text-right text-xs">{formatInvoice(p.endInvoice)}</Td>
                </Tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-muted/30 border-t font-semibold">
              <Td>Total</Td>
              {showCard && <Td className="hidden md:table-cell" />}
              <Td />
              <Td className="money text-right">{formatMoney(totals.perMonth)}</Td>
              <Td />
              <Td className="money text-right">{formatMoney(totals.left)}</Td>
              <Td className="money hidden text-right lg:table-cell">{formatMoney(totals.purchases)}</Td>
              <Td />
            </tr>
          </tfoot>
        </Table>
      )}
    </section>
  );
}

/** Do que é feita a fatura atual: à vista, parcelas novas, parcelas antigas, estornos. */
function CurrentComposition({ data, infos }: { data: Data; infos: Info[] }) {
  const current = new Map(infos.map((c) => [c.account.id, c.current]));
  const parts = { cash: 0, newInst: 0, oldInst: 0, credits: 0, count: 0 };
  for (const t of data.transactions) {
    if (!t.invoice_month || current.get(t.account_id) !== t.invoice_month.slice(0, 7)) continue;
    parts.count++;
    if (t.type === 'income') parts.credits += t.amount;
    else if ((t.installment_total ?? 0) < 2) parts.cash += t.amount;
    else if (t.installment_number === 1) parts.newInst += t.amount;
    else parts.oldInst += t.amount;
  }
  const gross = parts.cash + parts.newInst + parts.oldInst;
  const rows = [
    { label: 'Compras à vista', value: parts.cash, color: OTHER },
    { label: 'Parcelas novas (1ª parcela)', value: parts.newInst, color: KNOWN },
    { label: 'Parcelas de compras antigas', value: parts.oldInst, color: KNOWN, faded: true },
    { label: 'Estornos e créditos', value: -parts.credits, color: 'var(--success)' },
  ];
  return (
    <section className="bg-card rounded-lg border p-4">
      <h2 className="text-sm font-medium">Do que é feita a fatura atual</h2>
      <p className="text-muted-foreground text-[11px]">{plural(parts.count, 'lançamento', 'lançamentos')}</p>
      <ul className="mt-3 space-y-2.5">
        {rows.map((r) => (
          <li key={r.label} className="text-xs">
            <div className="flex justify-between gap-2">
              <span>{r.label}</span>
              <span className="money font-medium">
                {formatMoney(r.value)}
                {gross > 0 && r.value > 0 && (
                  <span className="text-muted-foreground ml-1 font-normal">{Math.round((r.value / gross) * 100)}%</span>
                )}
              </span>
            </div>
            <div className="bg-muted mt-1 h-1.5 overflow-hidden rounded-full" aria-hidden>
              <div
                className="h-full rounded-full"
                style={{
                  width: `${gross > 0 ? (Math.abs(r.value) / gross) * 100 : 0}%`,
                  backgroundColor: r.color,
                  opacity: r.faded ? 0.45 : 1,
                }}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Quanto falta pagar em parcelas, por categoria. */
function ByCategory({ active }: { active: InstallmentPurchase[] }) {
  const lookup = useCategoryLookup();
  const groups = new Map<string, { name: string; icon: string | null; color: string; value: number; count: number }>();
  for (const p of active) {
    const sub = lookup.get(p.categoryId);
    const parent = lookup.parentOf(sub) ?? sub;
    const key = parent?.id ?? 'none';
    const g = groups.get(key) ?? {
      name: parent?.name ?? 'Sem categoria',
      icon: lookup.iconOf(parent),
      color: lookup.colorOf(parent),
      value: 0,
      count: 0,
    };
    g.value += p.remainingValue;
    g.count++;
    groups.set(key, g);
  }
  const rows = [...groups.values()].sort((a, b) => b.value - a.value);
  const max = rows[0]?.value ?? 0;
  return (
    <section className="bg-card rounded-lg border p-4">
      <h2 className="text-sm font-medium">Parcelas por categoria</h2>
      <p className="text-muted-foreground text-[11px]">quanto ainda falta pagar</p>
      <ul className="mt-3 space-y-2">
        {rows.map((r) => (
          <li key={r.name} className="flex items-center gap-2 text-xs">
            <CategoryMark icon={r.icon} color={r.color} />
            <span className="w-28 shrink-0 truncate">{r.name}</span>
            <div className="flex h-3 min-w-0 flex-1 items-center">
              <div
                className="h-full rounded-r-[3px]"
                style={{ width: `${(r.value / max) * 100}%`, minWidth: 2, backgroundColor: r.color }}
              />
            </div>
            <span className="text-muted-foreground money w-6 text-right text-[11px]">{r.count}</span>
            <span className="money w-24 text-right font-medium">{formatMoney(r.value)}</span>
          </li>
        ))}
        {rows.length === 0 && (
          <li className="text-muted-foreground py-6 text-center text-sm">Nenhum parcelamento ativo.</li>
        )}
      </ul>
    </section>
  );
}

/** As parcelas que mais pesam na fatura todo mês. */
function Heaviest({ active }: { active: InstallmentPurchase[] }) {
  const rows = [...active].sort((a, b) => (b.current?.amount ?? 0) - (a.current?.amount ?? 0)).slice(0, 6);
  const perMonth = active.reduce((s, p) => s + (p.current?.amount ?? 0), 0);
  return (
    <section className="bg-card rounded-lg border p-4">
      <h2 className="text-sm font-medium">Parcelas que mais pesam</h2>
      <p className="text-muted-foreground text-[11px]">valor por mês na fatura atual</p>
      <ul className="mt-2 divide-y">
        {rows.map((p) => (
          <li key={p.key} className="flex items-center gap-2 py-1.5 text-xs">
            <span className="min-w-0 flex-1 truncate">{p.description}</span>
            <span className="text-muted-foreground money shrink-0 text-[11px]">
              {p.current?.n ?? p.total}/{p.total}
            </span>
            <span className="money w-20 shrink-0 text-right font-medium">{formatMoney(p.current?.amount ?? 0)}</span>
            <span className="text-muted-foreground money w-9 shrink-0 text-right text-[11px]">
              {perMonth > 0 ? `${Math.round(((p.current?.amount ?? 0) / perMonth) * 100)}%` : ''}
            </span>
          </li>
        ))}
        {rows.length === 0 && (
          <li className="text-muted-foreground py-6 text-center text-sm">Nenhum parcelamento ativo.</li>
        )}
      </ul>
    </section>
  );
}

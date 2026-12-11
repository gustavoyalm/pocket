import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAccounts } from '@/lib/accounts';
import { useCategoryLookup } from '@/lib/categories';
import { currentMonth } from '@/lib/dates';
import { dailySpending, elapsedDays, type DayPoint } from '@/lib/myMonth';
import { formatCompact } from '@/lib/reports';
import { useTransactions, type Transaction } from '@/lib/transactions';
import { cn, formatMoney } from '@/lib/utils';
import { useTransactionDialog } from './TransactionDialog';
import { CategoryMark } from './CategoryMark';
import { fmt } from './mobile/m';

const NOW = 'var(--chart-expense)';

/** Card "Gasto por dia" de um mês ("YYYY-MM"), com os gastos do dia clicado ao lado. */
export function DailySpendingCard({ month }: { month: string }) {
  const { data: transactions } = useTransactions(month);
  const elapsed = elapsedDays(month);
  if (!transactions) return <div className="bg-muted/60 my-6 mr-7 h-[300px] animate-pulse rounded-md" />;
  const d = dailySpending(transactions, month, elapsed);
  return (
    <DailyChart
      key={month}
      data={d.byDay}
      oldInstallments={d.oldInstallments}
      oldTotal={d.oldInstallmentsTotal}
      isCurrent={month === currentMonth()}
      elapsed={elapsed}
    />
  );
}

const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' });
const weekdayOf = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return weekday.format(new Date(y, m - 1, d)).replace('.', '');
};

const longDay = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
const longDayOf = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  const s = longDay.format(new Date(y, m - 1, d));
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/**
 * Barra do dia. Dia sem gasto (já passado) vira um tracinho na base, para aparecer no gráfico.
 * O dia selecionado fica forte; os outros, mais claros; depois de hoje (já lançado), bem claros.
 */
function DayBar(props: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: DayPoint;
  selected?: number;
}) {
  const { x = 0, y = 0, width = 0, height = 0, payload, selected } = props;
  if (!payload) return null;
  const isSelected = payload.day === selected;
  if (payload.total <= 0) {
    if (payload.future && !isSelected) return null;
    return (
      <rect
        x={x + width * 0.2}
        y={y - 2}
        width={width * 0.6}
        height={2}
        rx={1}
        fill={isSelected ? 'var(--foreground)' : 'var(--muted-foreground)'}
        opacity={isSelected ? 0.8 : 0.35}
      />
    );
  }
  const opacity = isSelected ? 1 : payload.future ? 0.25 : 0.5;
  const r = Math.min(3, width / 2, height);
  return (
    <path
      d={`M${x},${y + height}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${y + height}Z`}
      fill={NOW}
      fillOpacity={opacity}
    />
  );
}

export function DailyChart({
  data,
  oldInstallments,
  oldTotal,
  isCurrent,
  elapsed,
}: {
  data: DayPoint[];
  oldInstallments: Transaction[];
  oldTotal: number;
  isCurrent: boolean;
  elapsed: number;
}) {
  const past = data.filter((d) => !d.future);
  const spent = past.reduce((s, d) => s + d.total, 0);
  const zeroDays = past.filter((d) => d.total <= 0).length;
  const top = Math.max(0, ...past.map((d) => d.total));
  const topDay = past.find((d) => d.total === top && top > 0);
  const hasFuture = data.some((d) => d.future && d.total > 0);
  // Começa em hoje (mês atual) ou no dia mais pesado (outros meses). O componente é recriado ao trocar de mês.
  // 'old' = painel mostra as parcelas de compras antigas
  const [selected, setSelected] = useState<number | 'old'>(() => (isCurrent ? elapsed : (topDay?.day ?? 1)));
  const day = selected === 'old' ? null : (data[selected - 1] ?? data[0]);

  return (
    <section className="grid min-w-0 md:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 py-6 pr-7">
        <h2 className="text-[15px] font-semibold">Gasto por dia</h2>
        <div className="mt-1 mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs">
          <p
            className="text-muted-foreground mr-auto"
            title="Compras à vista e 1ª parcela, no dia da compra. Parcelas de compras de meses anteriores ficam à parte."
          >
            compras feitas no mês · clique num dia para ver os gastos
          </p>
          {past.length > 0 && (
            <>
              <span className="text-muted-foreground">
                média <span className="money text-foreground">{formatMoney(spent / past.length)}</span>
                /dia
              </span>
              <span className="text-muted-foreground">
                <span className="money text-foreground">{zeroDays}</span> {zeroDays === 1 ? 'dia' : 'dias'} sem gasto
              </span>
              {topDay && (
                <button
                  type="button"
                  onClick={() => setSelected(topDay.day)}
                  className="text-muted-foreground hover:text-foreground underline-offset-4 hover:underline"
                >
                  maior: <span className="money text-foreground">dia {topDay.day}</span> ({formatMoney(topDay.total)})
                </button>
              )}
            </>
          )}
          {oldInstallments.length > 0 && (
            <button
              type="button"
              aria-pressed={selected === 'old'}
              onClick={() => setSelected(selected === 'old' ? (isCurrent ? elapsed : (topDay?.day ?? 1)) : 'old')}
              title="Parcelas (2ª em diante) de compras feitas em meses anteriores: saem este mês, mas não são gasto deste mês"
              className={cn(
                'rounded-sm px-1.5 py-0.5 transition-colors',
                selected === 'old' ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              + parcelas antigas <span className="money font-medium">{formatMoney(oldTotal)}</span> (
              {oldInstallments.length})
            </button>
          )}
        </div>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              margin={{ top: 8, right: 4, bottom: 0, left: 0 }}
              barCategoryGap="18%"
              className="cursor-pointer"
              onClick={(state) => {
                const i = Number(state?.activeTooltipIndex);
                if (Number.isInteger(i) && data[i]) setSelected(data[i].day);
              }}
            >
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis
                dataKey="day"
                tickLine={false}
                axisLine={{ stroke: 'var(--border)' }}
                tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }}
                interval={0}
              />
              <YAxis
                tickFormatter={formatCompact}
                tickLine={false}
                axisLine={false}
                width={48}
                tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }}
              />
              {isCurrent && (
                <ReferenceLine
                  x={elapsed}
                  stroke="var(--muted-foreground)"
                  strokeDasharray="2 3"
                  label={{
                    value: 'hoje',
                    position: 'insideTopRight',
                    fill: 'var(--muted-foreground)',
                    fontSize: 10,
                  }}
                />
              )}
              <Tooltip
                isAnimationActive={false}
                cursor={{ fill: 'var(--accent)', opacity: 0.6 }}
                content={({ active, payload }) => {
                  const p = payload?.[0]?.payload as DayPoint | undefined;
                  if (!active || !p) return null;
                  return (
                    <div className="bg-popover text-popover-foreground rounded-md border px-3 py-2 text-xs shadow-md">
                      <p className="font-medium">
                        {weekdayOf(p.date)}, dia {p.day}
                        {p.future && <span className="text-muted-foreground font-normal"> · já lançado</span>}
                      </p>
                      <p className="money">
                        {p.total > 0
                          ? `${formatMoney(p.total)} · ${p.count} ${p.count === 1 ? 'gasto' : 'gastos'}`
                          : 'Sem gastos'}
                      </p>
                    </div>
                  );
                }}
              />
              <Bar
                dataKey="total"
                isAnimationActive={false}
                maxBarSize={28}
                shape={(props: unknown) => (
                  <DayBar {...(props as object)} selected={selected === 'old' ? -1 : selected} />
                )}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
        {hasFuture && (
          <p className="text-muted-foreground mt-1 text-[11px]">
            Barras claras depois de hoje: contas e parcelas já lançadas.
          </p>
        )}
      </div>
      {day ? (
        <SidePanel
          title={`${longDayOf(day.date)}${day.future ? ' · já lançado' : ''}`}
          total={day.total}
          items={day.items}
          empty="Nenhum gasto neste dia."
        />
      ) : (
        <SidePanel
          title="Parcelas de compras antigas"
          total={oldTotal}
          items={oldInstallments}
          empty="Nenhuma parcela antiga neste mês."
          showDate
        />
      )}
    </section>
  );
}

/** Painel ao lado do gráfico: os gastos do dia selecionado (ou as parcelas antigas). */
function SidePanel({
  title,
  total,
  items,
  empty,
  showDate,
}: {
  title: string;
  total: number;
  items: Transaction[];
  empty: string;
  showDate?: boolean;
}) {
  const { openTransaction } = useTransactionDialog();
  const lookup = useCategoryLookup();
  const { data: accounts } = useAccounts();
  const accountName = new Map(accounts?.map((a) => [a.id, a.name]));

  return (
    <div className="flex min-h-0 flex-col border-t md:h-[372px] md:border-t-0 md:border-l">
      <div className="border-b px-7 pt-6 pb-3">
        <p className="text-muted-foreground truncate text-xs">{title}</p>
        <p className="money mt-1 text-[22px] leading-7 font-semibold">{formatMoney(total)}</p>
        <p className="text-muted-foreground text-[11px]">
          {items.length === 0 ? 'nenhum gasto' : `${items.length} ${items.length === 1 ? 'gasto' : 'gastos'}`}
        </p>
      </div>
      {items.length === 0 ? (
        <p className="text-muted-foreground flex flex-1 items-center justify-center px-4 py-8 text-center text-sm">
          {empty}
        </p>
      ) : (
        <ul className="flex-1 overflow-y-auto">
          {items.map((t) => {
            const cat = lookup.get(t.category_id);
            return (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => openTransaction(t)}
                  className="hover:bg-muted/50 flex w-full items-center gap-2.5 border-b px-7 py-2 text-left"
                >
                  <CategoryMark icon={lookup.iconOf(cat)} color={lookup.colorOf(cat)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{t.description || cat?.name || 'Sem descrição'}</span>
                    <span className="text-muted-foreground block truncate text-[11px]">
                      {showDate && `${t.date.slice(8, 10)}/${t.date.slice(5, 7)} · `}
                      {cat?.name ?? 'Sem categoria'} · {accountName.get(t.account_id) ?? ''}
                      {t.installment_total && t.installment_total > 1
                        ? ` · ${t.installment_number}/${t.installment_total}`
                        : ''}
                      {!t.paid && ' · pendente'}
                    </span>
                  </span>
                  <span className="money shrink-0 text-sm font-medium">{fmt(t.amount)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

import { useMemo, useState } from 'react';
import { MNote, MSection, MSkeleton, MTitle, fmt, monthAbbr } from '@/components/mobile/m';
import { useCategoryLookup } from '@/lib/categories';
import { todayISO } from '@/lib/dates';
import { isNewPurchase, useTransactions, type Transaction } from '@/lib/transactions';
import { cn } from '@/lib/utils';

const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
/** Intensidade de cada nível (0 = sem gasto) sobre a cor primária */
const LEVEL_MIX = [0, 28, 50, 75, 100];

type Day = { iso: string; day: number; total: number; items: Transaction[]; future: boolean };

/**
 * Mapa de gastos do mês, no estilo dos quadradinhos de contribuição do GitHub:
 * um quadrado por dia, mais escuro quanto mais se gastou. Conta despesas pela data da compra
 * (cartão incluso), só compras novas (à vista ou 1ª parcela) e só até hoje.
 */
export function SpendingHeatmap({
  month,
  cardOnly,
  selected: controlled,
  onSelect,
}: {
  month: string;
  cardOnly?: boolean;
  /** Controlado por fora (ex.: Bolso filtra a lista pelo dia): o dia escolhido e quem trata o toque. */
  selected?: string | null;
  onSelect?: (day: string | null) => void;
}) {
  const { data: transactions } = useTransactions(month);
  const categories = useCategoryLookup();
  const [own, setOwn] = useState<string | null>(null);
  const isControlled = onSelect !== undefined;
  const selected = isControlled ? (controlled ?? null) : own;
  const setSelected = isControlled ? onSelect : setOwn;
  const today = todayISO();

  const { days, offset, thresholds, total, activeDays } = useMemo(() => {
    const [y, m] = month.split('-').map(Number);
    const count = new Date(y, m, 0).getDate();
    const days: Day[] = Array.from({ length: count }, (_, i) => {
      const iso = `${month}-${String(i + 1).padStart(2, '0')}`;
      return { iso, day: i + 1, total: 0, items: [], future: iso > today };
    });
    for (const t of transactions ?? []) {
      if (t.type !== 'expense' || !isNewPurchase(t) || (cardOnly && !t.invoice_month)) continue;
      const d = days[Number(t.date.slice(8, 10)) - 1];
      if (!d || d.future) continue;
      d.total += t.amount;
      d.items.push(t);
    }
    for (const d of days) d.items.sort((a, b) => b.amount - a.amount);
    // Níveis por quartis dos dias com gasto, como o GitHub
    const spent = days.map((d) => d.total).filter((v) => v > 0).sort((a, b) => a - b);
    const q = (p: number) => spent[Math.min(spent.length - 1, Math.floor(p * spent.length))] ?? 0;
    return {
      days,
      offset: new Date(y, m - 1, 1).getDay(),
      thresholds: [q(0.25), q(0.5), q(0.75)],
      total: spent.reduce((s, v) => s + v, 0),
      activeDays: spent.length,
    };
  }, [transactions, month, today, cardOnly]);

  if (!transactions)
    return (
      <MSection>
        <MSkeleton className="h-[260px]" />
      </MSection>
    );

  const level = (v: number) => (v <= 0 ? 0 : v <= thresholds[0] ? 1 : v <= thresholds[1] ? 2 : v <= thresholds[2] ? 3 : 4);
  const cellBg = (lv: number) =>
    lv === 0 ? 'var(--muted)' : `color-mix(in srgb, var(--primary) ${LEVEL_MIX[lv]}%, var(--muted))`;
  const sel = days.find((d) => d.iso === selected);
  const elapsed = days.filter((d) => !d.future).length;

  return (
    <MSection>
      <MTitle>Dias com gasto</MTitle>

      <div className="mt-3 flex items-start gap-5">
        <div>
          <div className="grid grid-cols-[repeat(7,26px)] gap-1">
            {WEEKDAYS.map((w, i) => (
              <span key={i} className="text-muted-foreground text-center text-[10px] leading-4 font-medium">
                {w}
              </span>
            ))}
            {Array.from({ length: offset }, (_, i) => (
              <span key={`pad-${i}`} className="size-[26px]" />
            ))}
            {days.map((d) => {
              const on = d.iso === selected;
              return (
                <button
                  key={d.iso}
                  type="button"
                  disabled={d.future}
                  onClick={() => setSelected(on ? null : d.iso)}
                  aria-label={`Dia ${d.day}: ${d.total > 0 ? fmt(d.total) : 'sem gasto'}`}
                  aria-pressed={on}
                  className={cn(
                    'size-[26px] rounded-[6px]',
                    d.future && 'border border-dashed border-[var(--input)]',
                    d.iso === today && !on && 'ring-foreground/50 ring-1',
                    on && 'ring-foreground ring-2',
                  )}
                  style={d.future ? undefined : { background: cellBg(level(d.total)) }}
                />
              );
            })}
          </div>
          <div className="text-muted-foreground mt-2 flex items-center gap-1 text-[10px]">
            <span className="mr-0.5">menos</span>
            {LEVEL_MIX.map((_, lv) => (
              <span key={lv} className="size-2.5 rounded-[3px]" style={{ background: cellBg(lv) }} />
            ))}
            <span className="ml-0.5">mais</span>
          </div>
        </div>

        {isControlled && sel ? (
          <div className="min-w-0 flex-1 space-y-3 pt-0.5">
            <div>
              <p className="text-muted-foreground text-xs">
                Dia {sel.day} de {monthAbbr(month)}
              </p>
              <p className="money mt-0.5 text-[17px] font-semibold">{sel.total > 0 ? fmt(sel.total) : '—'}</p>
            </div>
            <div>
              <p className="text-muted-foreground text-xs">Compras</p>
              <p className="money mt-0.5 text-[15px] font-semibold">{sel.items.length}</p>
            </div>
            <button type="button" onClick={() => setSelected(null)} className="text-foreground text-xs font-medium underline underline-offset-2">
              Ver o mês todo
            </button>
          </div>
        ) : (
        <div className="min-w-0 flex-1 space-y-3 pt-0.5">
          <div>
            <p className="text-muted-foreground text-xs">Gasto em {monthAbbr(month)}</p>
            <p className="money mt-0.5 text-[17px] font-semibold">{fmt(total)}</p>
          </div>
          <div>
            <p className="text-muted-foreground text-xs">Dias com gasto</p>
            <p className="money mt-0.5 text-[15px] font-semibold">
              {activeDays} <span className="text-muted-foreground text-xs font-normal">de {elapsed}</span>
            </p>
          </div>
          {activeDays > 0 && (
            <div>
              <p className="text-muted-foreground text-xs">Média por dia com gasto</p>
              <p className="money mt-0.5 text-[15px] font-semibold">{fmt(total / activeDays)}</p>
            </div>
          )}
        </div>
        )}
      </div>

      {sel && !isControlled && (
        <div className="mt-3">
          <div className="flex items-baseline justify-between">
            <span className="text-sm font-semibold">
              Dia {sel.day} de {monthAbbr(month)}
            </span>
            <span className="money text-muted-foreground text-xs">
              {sel.total > 0 ? `${fmt(sel.total)} · ${sel.items.length} ${sel.items.length === 1 ? 'gasto' : 'gastos'}` : 'sem gasto'}
            </span>
          </div>
          {sel.items.slice(0, 6).map((t) => (
            <div key={t.id} className="mt-1.5 flex min-h-10 items-center gap-2.5 border-t">
              <p className="min-w-0 flex-1 truncate text-sm">
                {t.description || categories.get(t.category_id)?.name || 'Sem descrição'}
              </p>
              <span className="money text-sm font-medium">{fmt(t.amount)}</span>
            </div>
          ))}
          {sel.items.length > 6 && <MNote className="mt-1.5 border-t pt-2">e mais {sel.items.length - 6}</MNote>}
        </div>
      )}
    </MSection>
  );
}

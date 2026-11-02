import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Change, formatPercent } from '@/components/reports/shared';
import { useCategories } from '@/lib/categories';
import { change, presetPeriod, previousPeriod, useCategoryReport } from '@/lib/reports';
import { cn, formatMoney } from '@/lib/utils';

const TOP = 5;
const BAR = 'var(--primary)';
const STORAGE_KEY = 'pocket:top-categories-period';
const options = ['este-mes', 'mes-passado', '3m'] as const;
type Option = (typeof options)[number];
const labels: Record<Option, { short: string; long: string }> = {
  'este-mes': { short: 'Mês', long: 'este mês' },
  'mes-passado': { short: 'Anterior', long: 'mês passado' },
  '3m': { short: '3M', long: 'últimos 3 meses' },
};

type Row = { id: string; name: string; total: number; previous: number };

function initialOption(): Option {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (options.includes(saved as Option)) return saved as Option;
  } catch {
    // sem storage: usa o padrão
  }
  return 'este-mes';
}

/** Categorias (pai) que mais gastaram no período, para a tela inicial. */
export function TopCategoriesWidget() {
  const [option, setOption] = useState<Option>(initialOption);
  const [hovered, setHovered] = useState<string | null>(null);
  const period = presetPeriod(option);
  const filters = { period, paidOnly: false, type: 'expense' as const };
  const { data: categories } = useCategories();
  const current = useCategoryReport(filters);
  const previous = useCategoryReport({ ...filters, period: previousPeriod(period) });

  const choose = (o: Option) => {
    setOption(o);
    try {
      localStorage.setItem(STORAGE_KEY, o);
    } catch {
      // ignora
    }
  };

  // Soma subcategorias na categoria-pai (mesma regra do relatório por categoria)
  const rows = useMemo<Row[]>(() => {
    if (!categories || !current.data) return [];
    const byId = new Map(categories.map((c) => [c.id, c]));
    const groups = new Map<string, Row>();
    const add = (id: string | null, key: 'total' | 'previous', value: number) => {
      const sub = id ? byId.get(id) : undefined;
      const parent = sub?.parent_id ? byId.get(sub.parent_id) : sub;
      const gid = parent?.id ?? 'none';
      let g = groups.get(gid);
      if (!g) {
        g = { id: gid, name: parent?.name ?? 'Sem categoria', total: 0, previous: 0 };
        groups.set(gid, g);
      }
      g[key] += value;
    };
    for (const r of current.data) add(r.categoryId, 'total', r.total);
    for (const r of previous.data ?? []) add(r.categoryId, 'previous', r.total);
    return [...groups.values()].filter((g) => g.total > 0).sort((a, b) => b.total - a.total);
  }, [categories, current.data, previous.data]);

  if (current.isLoading || !categories) return <div className="bg-muted/50 h-[214px] animate-pulse rounded-lg border" />;

  const total = rows.reduce((s, r) => s + r.total, 0);
  const previousTotal = rows.reduce((s, r) => s + r.previous, 0);
  const top = rows.slice(0, TOP);
  const rest = rows.length - top.length;
  const max = top[0]?.total ?? 0;
  const focus = top.find((r) => r.id === hovered);
  const link = `/relatorios?p=${option}`;

  return (
    <section className={cn('bg-card rounded-lg border p-4 transition-opacity', current.isFetching && 'opacity-60')}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-muted-foreground truncate text-xs">
            {focus ? focus.name : `Despesas por categoria · ${labels[option].long}`}
          </p>
          <p className="money mt-0.5 text-lg font-semibold">{formatMoney(focus ? focus.total : total)}</p>
          <p className="text-muted-foreground flex h-4 items-center gap-1 text-[11px]">
            {focus ? (
              <>
                <span className="money">{formatPercent(focus.total / total)}</span> do total ·
                <Change value={change(focus.total, focus.previous)} goodWhenUp={false} /> vs anterior
              </>
            ) : (
              total > 0 && (
                <>
                  <Change value={change(total, previousTotal)} goodWhenUp={false} /> vs período anterior
                </>
              )
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3 text-xs">
          <div className="flex items-center gap-2">
            {options.map((o) => (
              <button
                key={o}
                type="button"
                onClick={() => choose(o)}
                className={cn(
                  'underline-offset-4',
                  o === option ? 'text-foreground font-medium' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {labels[o].short}
              </button>
            ))}
          </div>
          <Link to={link} className="text-muted-foreground hover:text-foreground underline-offset-4 hover:underline">
            Detalhes
          </Link>
        </div>
      </div>

      {top.length === 0 ? (
        <p className="text-muted-foreground py-10 text-center text-sm">Nenhuma despesa no período.</p>
      ) : (
        <Link to={link} className="mt-3 block" onMouseLeave={() => setHovered(null)}>
          <div className="flex h-[112px] flex-col justify-between">
            {top.map((r, i) => {
              const active = hovered ? hovered === r.id : i === 0;
              return (
                <div key={r.id} onMouseEnter={() => setHovered(r.id)} className="flex items-center gap-2">
                  <span
                    className={cn(
                      'w-28 shrink-0 truncate text-[11px]',
                      active ? 'text-foreground font-medium' : 'text-muted-foreground',
                    )}
                  >
                    {r.name}
                  </span>
                  <div className="flex h-4 min-w-0 flex-1 items-center">
                    <div
                      className="h-full rounded-r-[3px] transition-opacity"
                      style={{
                        width: `${(r.total / max) * 100}%`,
                        minWidth: 2,
                        backgroundColor: BAR,
                        opacity: active ? 1 : 0.35,
                      }}
                    />
                  </div>
                  <span
                    className={cn(
                      'money w-20 shrink-0 text-right text-[11px]',
                      active ? 'text-foreground font-medium' : 'text-muted-foreground',
                    )}
                  >
                    {formatMoney(r.total)}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="text-muted-foreground mt-1.5 flex justify-between border-t pt-1.5 text-[11px]">
            <span>
              {rows.length} {rows.length === 1 ? 'categoria' : 'categorias'}
            </span>
            {rest > 0 && <span>+ {rest} fora do top {TOP}</span>}
          </div>
        </Link>
      )}
    </section>
  );
}

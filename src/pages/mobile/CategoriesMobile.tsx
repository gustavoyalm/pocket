import { useMemo, useState } from 'react';
import { ChevronDown, Circle } from 'lucide-react';
import { MHeader, MList, MTabs, fmt } from '@/components/mobile/m';
import { DEFAULT_COLOR, groupCategories, useCategories, useCategoryUsage, type Category } from '@/lib/categories';
import { categoryIcons } from '@/lib/categoryIcons';
import { currentMonth, formatMonth } from '@/lib/dates';
import { useCategoryReport } from '@/lib/reports';
import type { TransactionType } from '@/lib/transactions';
import { cn } from '@/lib/utils';
import { NewButton } from './AccountsMobile';
import { IconBox } from './TransactionsMobile';

/** Categorias no celular: as do mês por valor, com as subcategorias abrindo embaixo de cada uma. */
export function CategoriesMobile({
  onNew,
  onEdit,
}: {
  onNew: (type: TransactionType, parentId: string | null) => void;
  onEdit: (c: Category) => void;
}) {
  const month = currentMonth();
  const [type, setType] = useState<TransactionType>('expense');
  const [open, setOpen] = useState<string | null>(null);
  const { data: categories, isLoading } = useCategories();
  const { data: usage } = useCategoryUsage();
  const report = useCategoryReport({ period: { from: month, to: month }, paidOnly: false, type });

  const byCat = useMemo(() => new Map((report.data ?? []).map((r) => [r.categoryId, r])), [report.data]);
  const groups = useMemo(() => {
    return groupCategories(categories, type)
      .filter((g) => !g.archived)
      .map((g) => {
        const children = g.children
          .filter((c) => !c.archived)
          .map((c) => ({ c, total: byCat.get(c.id)?.total ?? 0, count: byCat.get(c.id)?.count ?? 0 }))
          .sort((a, b) => b.total - a.total || a.c.name.localeCompare(b.c.name));
        const total = children.reduce((s, x) => s + x.total, 0) + (byCat.get(g.id)?.total ?? 0);
        const uses = g.children.reduce((s, c) => s + (usage?.get(c.id) ?? 0), 0);
        return { g, children, total, uses };
      })
      .sort((a, b) => b.total - a.total || a.g.name.localeCompare(b.g.name));
  }, [categories, type, byCat, usage]);

  const count = (t: TransactionType) => groupCategories(categories, t).filter((g) => !g.archived).length;
  const total = groups.reduce((s, x) => s + x.total, 0);
  const max = Math.max(...groups.map((x) => x.total), 1);

  return (
    <div>
      <MHeader title="Categorias" back="/mais" right={<NewButton onClick={() => onNew(type, null)} />} />
      <MTabs<TransactionType>
        className="mx-5"
        value={type}
        onChange={setType}
        options={(['expense', 'income'] as const).map((t) => ({
          value: t,
          label: (
            <>
              {t === 'expense' ? 'Despesas' : 'Receitas'}
              <span className="text-muted-foreground text-[13px] font-normal">{count(t)}</span>
            </>
          ),
        }))}
      />
      <div className="text-muted-foreground flex justify-between px-9 pt-4 pb-1.5 text-xs">
        <span>{formatMonth(month)}, por valor</span>
        <span className="money">{fmt(total)}</span>
      </div>
      {isLoading && <div className="bg-card mx-4 h-60 animate-pulse rounded-[20px]" />}
      {groups.length > 0 && (
      <MList>
      {groups.map(({ g, children, total: t, uses }) => {
        const color = g.color ?? DEFAULT_COLOR;
        const Icon = g.icon ? categoryIcons[g.icon] : undefined;
        const expanded = open === g.id;
        return (
          <div key={g.id} className="border-t">
            <div className="flex items-start gap-3 px-5 py-3">
              <button type="button" onClick={() => onEdit(g)} aria-label={`Editar ${g.name}`}>
                <IconBox color={color}>{Icon ? <Icon className="size-[18px]" /> : <Circle className="size-2.5" fill="currentColor" />}</IconBox>
              </button>
              <button type="button" onClick={() => setOpen(expanded ? null : g.id)} className="flex min-w-0 flex-1 items-start gap-2 text-left">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-[15px] font-medium">{g.name}</span>
                    <span className="money text-[15px] font-semibold">{t > 0 ? fmt(t) : '—'}</span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-3">
                    <div className="bg-muted h-[3px] flex-1 rounded-full">
                      <div className="h-full rounded-full" style={{ width: `${(t / max) * 100}%`, background: color }} />
                    </div>
                    <span className="text-muted-foreground money shrink-0 text-xs">
                      {total > 0 ? `${Math.round((t / total) * 100)}% · ` : ''}
                      {uses} no total
                    </span>
                  </div>
                </div>
                <ChevronDown className={cn('text-muted-foreground mt-1 size-4 shrink-0 transition-transform', expanded && 'rotate-180')} />
              </button>
            </div>
            {expanded && (
              <div className="pb-2 pl-[68px]">
                {children.map(({ c, total: v, count: n }) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onEdit(c)}
                    className="flex h-10 w-full items-center gap-3 border-t pr-5 text-left text-[15px]"
                  >
                    <span className="flex-1 truncate">{c.name}</span>
                    {n > 0 && <span className="text-muted-foreground text-xs">{n}x</span>}
                    <span className="money w-20 text-right">{v > 0 ? fmt(v) : '—'}</span>
                  </button>
                ))}
                {children.length === 0 && (
                  <p className="text-muted-foreground border-t py-2 pr-5 text-xs">Sem subcategorias: crie uma para usar esta categoria.</p>
                )}
                <button type="button" onClick={() => onNew(type, g.id)} className="text-primary h-10 text-sm">
                  + Subcategoria
                </button>
              </div>
            )}
          </div>
        );
      })}
      </MList>
      )}
    </div>
  );
}

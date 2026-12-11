import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Dot, MHeader, MList, MNote, fmt, invoiceLabel } from '@/components/mobile/m';
import { useCategoryLookup } from '@/lib/categories';
import { currentMonth, monthDiff, shiftMonth } from '@/lib/dates';
import { supabase } from '@/lib/supabase';
import { DEFAULT_TAG_COLOR, type Tag } from '@/lib/tags';
import { cn } from '@/lib/utils';
import { NewButton } from './AccountsMobile';

type TagTx = { tag_id: string; amount: number; date: string; type: string; paid: boolean; category_id: string };

/** Transações com tag dos últimos 12 meses (uma linha por tag × transação) */
function useTagActivity(from: string) {
  return useQuery({
    queryKey: ['transactions', 'tag-activity', from],
    queryFn: async (): Promise<TagTx[]> => {
      const { data, error } = await supabase
        .from('transaction_tags')
        .select('tag_id, transactions!inner(amount, date, type, paid, category_id)')
        .gte('transactions.date', `${from}-01`);
      if (error) throw error;
      return data.flatMap((r) => {
        const t = r.transactions as unknown as { amount: number; date: string; type: string; paid: boolean; category_id: string } | null;
        return t ? [{ tag_id: r.tag_id, ...t, amount: Number(t.amount) }] : [];
      });
    },
  });
}

export function TagsMobile({ tags, isLoading, onNew, onEdit }: { tags: Tag[] | undefined; isLoading: boolean; onNew: () => void; onEdit: (t: Tag) => void }) {
  const now = currentMonth();
  const from = shiftMonth(now, -11);
  const { data: activity } = useTagActivity(from);
  const cat = useCategoryLookup();

  const stats = useMemo(() => {
    const m = new Map<string, { months: number[]; total: number; count: number; pending: number; cats: Map<string, number>; last: string }>();
    for (const t of activity ?? []) {
      const s = m.get(t.tag_id) ?? { months: Array(12).fill(0), total: 0, count: 0, pending: 0, cats: new Map(), last: '' };
      const i = monthDiff(from, t.date.slice(0, 7));
      if (i >= 0 && i < 12) s.months[i] += t.amount;
      s.total += t.amount;
      s.count++;
      if (!t.paid && t.type === 'income') s.pending += t.amount;
      const p = cat.parentOf(cat.get(t.category_id)) ?? cat.get(t.category_id);
      if (p) s.cats.set(p.name, (s.cats.get(p.name) ?? 0) + t.amount);
      if (t.date > s.last) s.last = t.date;
      m.set(t.tag_id, s);
    }
    return m;
  }, [activity, from, cat]);

  const sorted = [...(tags ?? [])].sort((a, b) => (stats.get(b.id)?.total ?? 0) - (stats.get(a.id)?.total ?? 0));

  return (
    <div>
      <MHeader title="Tags" back="/mais" right={<NewButton onClick={onNew} />} />
      <MNote className="mx-5 -mt-1">Marcadores livres que cruzam categorias: uma viagem, um projeto, um reembolso.</MNote>
      <div className="text-muted-foreground flex justify-between px-9 pt-4 pb-1.5 text-xs">
        <span>Últimos 12 meses</span>
        <span>usos · total</span>
      </div>
      {isLoading && <div className="bg-card mx-4 h-40 animate-pulse rounded-[20px]" />}
      {!isLoading && !sorted.length && (
        <MNote className="px-5 py-10 text-center text-sm">Nenhuma tag ainda. Digite tags ao lançar uma transação, ou crie uma aqui.</MNote>
      )}
      {sorted.length > 0 && (
      <MList>
      {sorted.map((tag) => {
        const s = stats.get(tag.id);
        const color = tag.color ?? DEFAULT_TAG_COLOR;
        const max = Math.max(...(s?.months ?? [0]), 1);
        const cats = s ? [...s.cats.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([n]) => n) : [];
        const sub = !s
          ? 'Sem uso nos últimos 12 meses'
          : [cats.join(', '), s.pending > 0 ? `${fmt(s.pending)} a receber` : `última em ${s.last.slice(8, 10)}/${s.last.slice(5, 7)}`]
              .filter(Boolean)
              .join(' · ');
        return (
          <button key={tag.id} type="button" onClick={() => onEdit(tag)} className="active:bg-muted block w-full border-t px-5 py-3 text-left">
            <div className="flex items-baseline gap-3">
              <Dot color={color} className="translate-y-[-2px]" />
              <span className="min-w-0 flex-1 truncate text-[15px] font-medium">#{tag.name}</span>
              <span className="text-muted-foreground text-[13px]">
                {s?.count ?? 0} {s?.count === 1 ? 'uso' : 'usos'}
              </span>
              <span className="money w-24 text-right text-[15px] font-semibold">{s ? fmt(s.total) : '—'}</span>
            </div>
            <p className="text-muted-foreground mt-0.5 truncate pl-5 text-xs">{sub}</p>
            <div className="mt-2.5 flex h-[18px] items-end gap-[3px] pl-5">
              {(s?.months ?? Array(12).fill(0)).map((v, i) => (
                <div
                  key={i}
                  className={cn('flex-1', v > 0 ? 'rounded-t-[2px]' : '')}
                  style={{ height: v > 0 ? Math.max(4, (v / max) * 18) : 1, background: v > 0 ? color : 'var(--border)' }}
                />
              ))}
            </div>
          </button>
        );
      })}
      </MList>
      )}
      {sorted.length > 0 && (
        <MNote className="mx-9">
          Barras: uso mês a mês, {invoiceLabel(from)} a {invoiceLabel(now)}. Toque para editar a tag.
        </MNote>
      )}
    </div>
  );
}

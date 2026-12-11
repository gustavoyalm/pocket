import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { MGroupLabel, MHeader, MList, MNote, fmt, invoiceLabel, monthAbbr, monthLabel } from '@/components/mobile/m';
import { useAccounts } from '@/lib/accounts';
import { invoiceFor, isCard, useInvoices } from '@/lib/cards';
import { useCategories } from '@/lib/categories';
import { currentMonth, shiftMonth, todayISO } from '@/lib/dates';
import { useForecast } from '@/lib/forecast';
import { useCategoryReport, useMonthlyReport, useTagReport } from '@/lib/reports';
import { useTagLookup } from '@/lib/tags';
import { cn } from '@/lib/utils';

const pctTxt = (d: number) => `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(Math.round(d * 100))}%`;

/** Relatórios no celular: uma linha por relatório, com o número do mês e um mini-gráfico. */
export function ReportsHubMobile() {
  const month = currentMonth();
  return (
    <div>
      <MHeader title="Relatórios" back="/mais" />
      <MNote className="mx-5 -mt-1">Números de {monthLabel(month)} · toque para abrir o relatório</MNote>
      <section className="mt-6">
        <MGroupLabel>Cartões</MGroupLabel>
        <MList variant="group">
          <InvoiceRow />
        </MList>
      </section>
      <section className="mt-6">
        <MGroupLabel>Gastos e receitas</MGroupLabel>
        <MList variant="group">
          <CategoryRow month={month} />
          <MonthlyRow month={month} />
          <TagRow month={month} />
        </MList>
      </section>
      <section className="mt-6">
        <MGroupLabel>Planejamento</MGroupLabel>
        <MList variant="group">
          <PayableRow />
        </MList>
      </section>
    </div>
  );
}

function Row({ to, title, sub, value, extra, chart }: { to: string; title: string; sub: ReactNode; value: ReactNode; extra?: ReactNode; chart: ReactNode }) {
  return (
    <Link to={to} className="active:bg-muted flex min-h-[84px] items-center gap-3 border-t py-3 pr-4 pl-5">
      <div className="min-w-0 flex-1">
        <p className="truncate text-[17px] font-medium">{title}</p>
        <p className="text-muted-foreground truncate text-[13px]">{sub}</p>
        <p className="money mt-0.5 truncate text-[17px] font-semibold">
          {value} {extra && <span className="text-[15px] font-medium">{extra}</span>}
        </p>
      </div>
      <div className="w-[92px] shrink-0">{chart}</div>
      <ChevronRight className="size-[15px] shrink-0 text-[#636366]" />
    </Link>
  );
}

function Bars({ values, highlight, height = 40, colors }: { values: number[]; highlight?: number; height?: number; colors?: string[] }) {
  const max = Math.max(...values, 1);
  return (
    <div className="flex items-end gap-[3px]" style={{ height }}>
      {values.map((v, i) => (
        <div
          key={i}
          className="flex-1 rounded-t-[2px]"
          style={{
            height: Math.max(2, (v / max) * height),
            background: colors?.[i] ?? (i === highlight ? 'var(--primary)' : 'var(--muted)'),
          }}
        />
      ))}
    </div>
  );
}

function InvoiceRow() {
  const { data: accounts } = useAccounts();
  const card = accounts?.find((a) => isCard(a) && !a.archived);
  const { data: invoices } = useInvoices(card?.id);
  if (!card) return null;
  const open = card.closing_day && card.due_day ? invoiceFor(todayISO(), card) : currentMonth();
  const list = (invoices ?? []).filter((i) => i.month <= open).slice(-6);
  const cur = list.find((i) => i.month === open);
  const prev = list.find((i) => i.month === shiftMonth(open, -1));
  const d = cur && prev && prev.total > 0 ? cur.total / prev.total - 1 : null;
  return (
    <Row
      to="/relatorios-2/fatura"
      title="Analisador de fatura"
      sub={`${card.name} · fatura ${invoiceLabel(open)} (aberta)`}
      value={fmt(cur?.total ?? 0)}
      extra={d !== null && <span className={d > 0 ? 'text-warning' : 'text-success'}>{pctTxt(d)} vs {monthAbbr(prev!.month)}</span>}
      chart={<Bars values={list.map((i) => i.total)} highlight={list.length - 1} />}
    />
  );
}

function CategoryRow({ month }: { month: string }) {
  const { data: categories } = useCategories();
  const now = useCategoryReport({ period: { from: month, to: month }, paidOnly: false, type: 'expense' });
  const base = useCategoryReport({ period: { from: shiftMonth(month, -3), to: shiftMonth(month, -1) }, paidOnly: false, type: 'expense' });
  const rows = useMemo(() => {
    if (!categories || !now.data) return [];
    const byId = new Map(categories.map((c) => [c.id, c]));
    const g = new Map<string, { name: string; color: string; total: number }>();
    for (const r of now.data) {
      const sub = byId.get(r.categoryId);
      const p = sub?.parent_id ? byId.get(sub.parent_id) : sub;
      const k = p?.id ?? 'none';
      const x = g.get(k) ?? { name: p?.name ?? 'Sem categoria', color: p?.color ?? '#8e8e93', total: 0 };
      x.total += r.total;
      g.set(k, x);
    }
    return [...g.values()].sort((a, b) => b.total - a.total);
  }, [categories, now.data]);
  const total = rows.reduce((s, r) => s + r.total, 0);
  const avg = (base.data ?? []).reduce((s, r) => s + r.total, 0) / 3;
  const d = avg > 0 ? total / avg - 1 : null;
  const top = rows.slice(0, 4);
  return (
    <Row
      to={`/relatorios?p=custom&de=${month}&ate=${month}`}
      title="Por categoria"
      sub={top.slice(0, 3).map((r) => `${r.name} ${total ? Math.round((r.total / total) * 100) : 0}%`).join(' · ') || 'Nenhuma despesa'}
      value={fmt(total)}
      extra={d !== null && <span className={d > 0 ? 'text-warning' : 'text-success'}>{pctTxt(d)} vs média</span>}
      chart={
        <div className="text-right">
          <div className="flex h-2 gap-px overflow-hidden rounded-[2px]">
            {top.map((r) => (
              <div key={r.name} style={{ width: `${(r.total / (total || 1)) * 100}%`, background: r.color }} />
            ))}
            <div className="flex-1 bg-[#48484a]" />
          </div>
          <p className="text-muted-foreground mt-2 text-[13px]">{rows.length} categorias</p>
        </div>
      }
    />
  );
}

function MonthlyRow({ month }: { month: string }) {
  const { data } = useMonthlyReport({ period: { from: shiftMonth(month, -5), to: month }, paidOnly: false, basis: 'cash' });
  const months = data ?? [];
  const avg = months.length ? months.reduce((s, m) => s + m.net, 0) / months.length : 0;
  const cur = months.at(-1);
  const max = Math.max(...months.flatMap((m) => [m.income, m.expense]), 1);
  return (
    <Row
      to="/relatorios?r=mensal"
      title="Evolução mensal"
      sub="Resultado médio dos últimos 6 meses"
      value={`${avg >= 0 ? '+' : '−'}${fmt(Math.abs(avg))}/mês`}
      extra={cur && <span className={cur.net >= 0 ? 'text-success' : 'text-destructive'}>{monthAbbr(cur.month)} {cur.net >= 0 ? '+' : '−'}{Math.abs(Math.round(cur.net)).toLocaleString('pt-BR')}</span>}
      chart={
        <div className="flex h-10 items-end gap-[5px]">
          {months.map((m) => (
            <div key={m.month} className="flex flex-1 items-end gap-px">
              <div className="bg-success flex-1 rounded-t-[1px]" style={{ height: Math.max(2, (m.income / max) * 40) }} />
              <div className="flex-1 rounded-t-[1px] bg-[#8e8e93]" style={{ height: Math.max(2, (m.expense / max) * 40) }} />
            </div>
          ))}
        </div>
      }
    />
  );
}

function TagRow({ month }: { month: string }) {
  const { data } = useTagReport({ period: { from: month, to: month }, paidOnly: false, type: 'expense' });
  const tags = useTagLookup();
  const rows = [...(data ?? [])].sort((a, b) => b.total - a.total);
  const total = rows.reduce((s, r) => s + r.total, 0);
  const name = (id: string | null) => (id && tags.get(id)?.name) || 'sem tag';
  return (
    <Row
      to="/relatorios?r=tags"
      title="Por tag"
      sub={rows.slice(0, 3).map((r) => name(r.tagId)).join(' · ') || 'Nenhuma tag no mês'}
      value={fmt(total)}
      extra={rows[0] && total > 0 && <span className="text-muted-foreground">{name(rows[0].tagId)} {Math.round((rows[0].total / total) * 100)}%</span>}
      chart={<Bars values={rows.slice(0, 3).map((r) => r.total)} highlight={0} />}
    />
  );
}

function PayableRow() {
  const { data } = useForecast(7);
  const months = data?.months.slice(1, 7) ?? [];
  const total = months.reduce((s, m) => s + m.payable, 0);
  const heavy = months.reduce<(typeof months)[number] | undefined>((b, m) => (!b || m.payable > b.payable ? m : b), undefined);
  const idx = heavy ? months.indexOf(heavy) : -1;
  return (
    <Row
      to="/relatorios?r=a-pagar&meses=6"
      title="Contas a pagar"
      sub={`Próximos 6 meses${heavy ? ` · ${monthAbbr(heavy.month)} é o mais pesado` : ''}`}
      value={fmt(total)}
      extra={heavy && <span className={cn('text-warning')}>{monthAbbr(heavy.month)} {Math.round(heavy.payable).toLocaleString('pt-BR')}</span>}
      chart={<Bars values={months.map((m) => m.payable)} highlight={idx} />}
    />
  );
}

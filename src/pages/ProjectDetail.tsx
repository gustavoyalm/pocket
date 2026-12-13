import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, FileDown, Pencil, X } from 'lucide-react';
import {
  Dot,
  MBar,
  MHeader,
  MNote,
  MSection,
  MSegmented,
  MSkeleton,
  MTitle,
  fmt,
  invoiceLabel,
  monthAbbr,
} from '@/components/mobile/m';
import { PageHeader } from '@/components/PageHeader';
import { TransactionTable } from '@/components/TransactionTable';
import { useTransactionDialog } from '@/components/TransactionDialog';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useAccounts } from '@/lib/accounts';
import { useCategoryLookup } from '@/lib/categories';
import { todayISO } from '@/lib/dates';
import { DEFAULT_PROJECT_COLOR, useProjects, useProjectTransactions, type Project } from '@/lib/projects';
import { useProjectSummary, type CatGroup, type ProjectSummary } from '@/lib/projectSummary';
import type { Transaction } from '@/lib/transactions';
import { useIsMobile } from '@/lib/useMediaQuery';
import { cn, formatMoney } from '@/lib/utils';
import { ProjectForm } from './Projects';

type Status = 'all' | 'open' | 'settled' | 'income' | 'expense';

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const ddmmyy = (iso: string) => `${ddmm(iso)}/${iso.slice(2, 4)}`;

/** Tela de um projeto: quanto custou, quanto já foi pago, em quais categorias e as transações dele. */
export function ProjectDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const { data: projects } = useProjects();
  const project = projects?.find((p) => p.id === id);
  const { data } = useProjectTransactions(id);
  const categories = useCategoryLookup();
  const { openTransaction } = useTransactionDialog();
  const [status, setStatus] = useState<Status>('all');
  const [catId, setCatId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const today = todayISO();

  const summary = useProjectSummary(data);

  const filtered = useMemo(() => {
    if (!data) return [];
    return data.transactions.filter((t) => {
      if (status === 'income' || status === 'expense') {
        if (t.type !== status) return false;
      } else if (status !== 'all' && t.type !== 'expense') return false;
      if (status === 'open' && data.isSettled(t)) return false;
      if (status === 'settled' && !data.isSettled(t)) return false;
      if (catId) {
        const sub = categories.get(t.category_id);
        if (((categories.parentOf(sub) ?? sub)?.id ?? 'none') !== catId) return false;
      }
      return true;
    });
  }, [data, status, catId, categories]);

  if (projects && !project) return <Navigate to="/projetos" replace />;

  const dialog = project && (
    <Dialog open={editing} onClose={() => setEditing(false)} title="Editar projeto">
      {editing && (
        <ProjectForm
          project={project}
          onDone={() => setEditing(false)}
          onDeleted={() => navigate('/projetos', { replace: true })}
        />
      )}
    </Dialog>
  );
  const catName = catId ? summary?.cats.find((c) => c.id === catId)?.name : null;
  function showRows(filter: Status) {
    setCatId(null);
    setStatus(filter);
    requestAnimationFrame(() => document.getElementById('project-rows')?.scrollIntoView({ block: 'center' }));
  }
  const statusOptions = [
    { value: 'all' as const, label: 'Todas' },
    { value: 'expense' as const, label: 'Gastos' },
    { value: 'income' as const, label: 'Receitas' },
    { value: 'open' as const, label: 'A pagar' },
    { value: 'settled' as const, label: 'Pagas' },
  ];

  if (isMobile)
    return (
      <div>
        <MHeader
          title={project?.name ?? ''}
          back="/projetos"
          right={
            <div className="flex items-center">
              <Link
                to={`/projetos/${id}/relatorio`}
                aria-label="Gerar PDF do projeto"
                className="text-muted-foreground flex size-11 items-center justify-center"
              >
                <FileDown className="size-[18px]" />
              </Link>
              <button
                type="button"
                aria-label="Editar projeto"
                onClick={() => setEditing(true)}
                className="text-muted-foreground flex size-11 items-center justify-center"
              >
                <Pencil className="size-[18px]" />
              </button>
            </div>
          }
        />
        {!project || !summary ? (
          <MSection>
            <MSkeleton className="h-[300px]" />
          </MSection>
        ) : (
          <>
            <SummaryMobile showRows={showRows} project={project} s={summary} />
            {summary.cats.length > 0 && (
              <MSection>
                <MTitle right={<span className="text-muted-foreground text-xs">toque para filtrar</span>}>Por categoria</MTitle>
                <CategoryList cats={summary.cats} total={summary.expense} selected={catId} onSelect={setCatId} />
              </MSection>
            )}
            {summary.months.length > 1 && (
              <MSection>
                <MTitle>Mês a mês</MTitle>
                <MonthBars months={summary.months} color={project.color ?? DEFAULT_PROJECT_COLOR} />
              </MSection>
            )}
            <MSection className="pb-3">
              <MTitle right={<span className="text-muted-foreground text-xs">{filtered.length}</span>}>Transações</MTitle>
              <div id="project-rows" className="overflow-x-auto"><div className="min-w-[340px]"><MSegmented size="sm" className="mt-3" value={status} onChange={setStatus} options={statusOptions} /></div></div>
              {catName && <CatFilter name={catName} onClear={() => setCatId(null)} />}
              {filtered.length === 0 && (
                <MNote className="py-6 text-center">
                  {summary.count === 0
                    ? 'Nenhuma transação ainda. Escolha este projeto ao lançar ou editar uma transação.'
                    : 'Nenhuma transação aqui.'}
                </MNote>
              )}
              {filtered.map((t) => (
                <MobileTx key={t.id} t={t} settled={data!.isSettled(t)} today={today} onOpen={() => openTransaction(t)} />
              ))}
            </MSection>
          </>
        )}
        {dialog}
      </div>
    );

  return (
    <div className="space-y-4">
      <PageHeader
        title={project?.name ?? 'Projeto'}
        actions={
          <>
            <Button size="sm" variant="outline" onClick={() => navigate(`/projetos/${id}/relatorio`)} disabled={!project}>
              <FileDown />
              Gerar PDF
            </Button>
            <Button size="sm" variant="outline" onClick={() => setEditing(true)} disabled={!project}>
              <Pencil />
              Editar
            </Button>
          </>
        }
      >
        <Link
          to="/projetos"
          className="text-muted-foreground hover:text-foreground order-first -mr-2 flex items-center"
          aria-label="Voltar para Projetos"
        >
          <ChevronLeft className="size-4" />
        </Link>
        {project?.description && <span className="text-muted-foreground text-xs">{project.description}</span>}
      </PageHeader>

      {!project || !summary ? (
        <div className="bg-muted/50 h-60 animate-pulse rounded-lg border" />
      ) : (
        <>
          <div className="bg-card grid grid-cols-2 gap-px overflow-hidden rounded-lg border md:grid-cols-5 [&>div]:px-4 [&>div]:py-3">
            <Stat onClick={() => showRows("expense")} label="Total gasto" value={formatMoney(summary.expense)} strong />
            <Stat onClick={() => showRows("settled")} label="Pago" value={formatMoney(summary.settled)} hint={pctOf(summary.settled, summary.expense)} />
            <Stat onClick={() => showRows("open")} label="A pagar"
              value={formatMoney(summary.open)}
              hint={summary.overdue > 0 ? `${formatMoney(summary.overdue)} atrasado` : pctOf(summary.open, summary.expense)}
              tone={summary.overdue > 0 ? 'danger' : summary.open > 0 ? 'warn' : undefined}
            />
            <Stat onClick={() => showRows("income")} label="Receitas"
              value={summary.income ? formatMoney(summary.income) : '—'}
              hint={summary.income > summary.received ? `${formatMoney(summary.income - summary.received)} a receber` : undefined}
            />
            <Stat onClick={() => showRows("all")} label="Transações" value={String(summary.count)} hint={period(project)} />
          </div>
          {summary.expense > 0 && <PaidBar settled={summary.settled} total={summary.expense} />}

          <div className="grid items-start gap-4 lg:grid-cols-[340px_1fr]">
            <div className="space-y-4">
              <section className="bg-card rounded-lg border p-4">
                <h2 className="text-sm font-semibold">Por categoria</h2>
                {summary.cats.length ? (
                  <CategoryList cats={summary.cats} total={summary.expense} selected={catId} onSelect={setCatId} />
                ) : (
                  <p className="text-muted-foreground mt-2 text-xs">Sem despesas.</p>
                )}
              </section>
              {summary.months.length > 1 && (
                <section className="bg-card rounded-lg border p-4">
                  <h2 className="text-sm font-semibold">Mês a mês</h2>
                  <MonthBars months={summary.months} color={project.color ?? DEFAULT_PROJECT_COLOR} />
                </section>
              )}
            </div>
            <div className="min-w-0 space-y-2">
              <div className="flex items-center gap-2">
                <div id="project-rows" className="overflow-x-auto"><div className="min-w-[340px]"><MSegmented size="sm" className="w-full" value={status} onChange={setStatus} options={statusOptions} /></div></div>
                {catName && <CatFilter name={catName} onClear={() => setCatId(null)} />}
                <span className="text-muted-foreground ml-auto text-xs">
                  {filtered.length} {filtered.length === 1 ? 'transação' : 'transações'}
                </span>
              </div>
              {filtered.length ? (
                <TransactionTable transactions={filtered} onSelect={openTransaction} compact />
              ) : (
                <div className="text-muted-foreground rounded-lg border border-dashed py-12 text-center text-sm">
                  {summary.count === 0
                    ? 'Nenhuma transação ainda. Escolha este projeto ao lançar ou editar uma transação.'
                    : 'Nenhuma transação aqui.'}
                </div>
              )}
            </div>
          </div>
        </>
      )}
      {dialog}
    </div>
  );
}

const pctOf = (v: number, total: number) => (total > 0 ? `${Math.round((v / total) * 100)}% do total` : undefined);
const period = (p: Project) =>
  !p.first ? undefined : p.first === p.last ? ddmmyy(p.first) : `${ddmmyy(p.first)} a ${ddmmyy(p.last!)}`;

function Stat({
  onClick,
  label,
  value,
  hint,
  strong,
  tone,
}: {
  onClick: () => void;
  label: string;
  value: string;
  hint?: string;
  strong?: boolean;
  tone?: 'warn' | 'danger';
}) {
  return (
    <div className="bg-card relative">
      <button type="button" className="absolute inset-0 hover:bg-muted/30" onClick={onClick} aria-label={'Filtrar por ' + label} />
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className={cn('money mt-0.5 font-semibold', strong ? 'text-lg' : 'text-[15px]')}>{value}</p>
      {hint && (
        <p
          className={cn(
            'mt-0.5 text-xs',
            tone === 'danger' ? 'text-destructive' : tone === 'warn' ? 'text-warning' : 'text-muted-foreground',
          )}
        >
          {hint}
        </p>
      )}
    </div>
  );
}

function PaidBar({ settled, total, className }: { settled: number; total: number; className?: string }) {
  const pct = total > 0 ? settled / total : 0;
  return (
    <div className={cn('flex h-2 gap-0.5 overflow-hidden rounded-full', className)}>
      {settled > 0 && <div className="bg-foreground" style={{ width: `${pct * 100}%` }} />}
      {total - settled > 0.004 && <div style={{ width: `${(1 - pct) * 100}%`, background: 'var(--warning)' }} />}
    </div>
  );
}

function SummaryMobile({ project, s, showRows }: { showRows: (filter: Status) => void; project: Project; s: ProjectSummary }) {
  return (
    <MSection className="pt-3 pb-[22px]">
      {project.description && <MNote className="mb-3">{project.description}</MNote>}
      <p className="text-muted-foreground text-xs">Total gasto</p>
      <button type="button" onClick={() => showRows("expense")} className="money mt-1 text-[34px] leading-10 font-semibold tracking-[-0.02em]">{formatMoney(s.expense)}</button>
      <MNote className="mt-1">
        {s.count} {s.count === 1 ? 'transação' : 'transações'}
        {period(project) && ` · ${period(project)}`}
      </MNote>
      {s.expense > 0 && <PaidBar settled={s.settled} total={s.expense} className="mt-4" />}
      <div className="mt-3 grid grid-cols-3">
        <div>
          <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <span className="bg-foreground size-2 rounded-[2px]" />
            Pago
          </p>
          <button type="button" onClick={() => showRows("settled")} aria-label={"Ver despesas pagas " + fmt(s.settled)} className="money min-h-11 text-[15px] font-semibold">{fmt(s.settled)}</button>
        </div>
        <div className="border-l pl-3.5">
          <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <span className="size-2 rounded-[2px]" style={{ background: 'var(--warning)' }} />A pagar
          </p>
          <button type="button" onClick={() => showRows("open")} aria-label={"Ver despesas a pagar " + fmt(s.open)} className="money min-h-11 text-[15px] font-semibold">{fmt(s.open)}</button>
          {s.overdue > 0 && <p className="text-destructive mt-px text-[11px]">{fmt(s.overdue)} atrasado</p>}
        </div>
        <div className="border-l pl-3.5">
          <p className="text-muted-foreground text-xs">Receitas</p>
          <button type="button" onClick={() => showRows("income")} aria-label={"Ver receitas " + fmt(s.income)} className="money min-h-11 text-[15px] font-semibold">{s.income ? fmt(s.income) : '—'}</button>
          {s.income > s.received && (
            <p className="text-muted-foreground mt-px text-[11px]">{fmt(s.income - s.received)} a receber</p>
          )}
        </div>
      </div>
    </MSection>
  );
}

function CategoryList({
  cats,
  total,
  selected,
  onSelect,
}: {
  cats: CatGroup[];
  total: number;
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  return (
    <div className="mt-2">
      {cats.map((c) => {
        const on = selected === c.id;
        const subs = c.subs.length > 1 || c.subs[0]?.[0] !== c.name ? c.subs.map(([n]) => n).join(', ') : null;
        return (
          <button
            key={c.id}
            type="button"
            aria-pressed={on}
            onClick={() => onSelect(on ? null : c.id)}
            className={cn('block w-full border-t py-2.5 text-left first:border-t-0', selected && !on && 'opacity-50')}
          >
            <div className="flex items-baseline gap-2">
              <Dot color={c.color} className="translate-y-[-1px]" />
              <span className={cn('min-w-0 flex-1 truncate text-sm', on && 'font-semibold')}>{c.name}</span>
              <span className="text-muted-foreground text-xs">{Math.round((c.total / total) * 100)}%</span>
              <span className="money w-24 text-right text-sm font-medium">{fmt(c.total)}</span>
            </div>
            {subs && <p className="text-muted-foreground mt-0.5 truncate pl-4 text-xs">{subs}</p>}
            <div className="mt-1.5 pl-4">
              <MBar value={c.total / (cats[0]?.total || 1)} color={c.color} />
            </div>
            {c.settled < c.total - 0.004 && (
              <p className="text-warning mt-1 pl-4 text-[11px]">{fmt(c.total - c.settled)} a pagar</p>
            )}
          </button>
        );
      })}
    </div>
  );
}

function MonthBars({ months, color }: { months: [string, number][]; color: string }) {
  const max = Math.max(...months.map(([, v]) => v), 1);
  return (
    <div className="mt-3 flex h-24 items-end gap-1.5">
      {months.map(([m, v]) => (
        <div key={m} className="flex min-w-0 flex-1 flex-col items-center gap-1" title={`${invoiceLabel(m)}: ${fmt(v)}`}>
          <span className="money text-muted-foreground text-[10px]">
            {v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')}k` : Math.round(v)}
          </span>
          <div className="w-full max-w-8 rounded-t-[3px]" style={{ height: Math.max(3, (v / max) * 56), background: color }} />
          <span className="text-muted-foreground text-[10px]">{monthAbbr(m)}</span>
        </div>
      ))}
    </div>
  );
}

function CatFilter({ name, onClear }: { name: string; onClear: () => void }) {
  return (
    <button
      type="button"
      onClick={onClear}
      className="bg-muted mt-2 inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs md:mt-0"
    >
      {name}
      <X className="size-3" />
    </button>
  );
}

function MobileTx({ t, settled, today, onOpen }: { t: Transaction; settled: boolean; today: string; onOpen: () => void }) {
  const categories = useCategoryLookup();
  const { data: accounts } = useAccounts();
  const account = accounts?.find((a) => a.id === t.account_id)?.name;
  const income = t.type === 'income';
  const statusText = income
    ? t.paid
      ? 'recebido'
      : 'a receber'
    : settled
      ? 'pago'
      : t.invoice_month
        ? `fatura ${invoiceLabel(t.invoice_month.slice(0, 7))}`
        : t.date < today
          ? 'atrasado'
          : 'a pagar';
  return (
    <button type="button" onClick={onOpen} className="mt-1.5 flex min-h-[56px] w-full items-center gap-3 border-t py-2 text-left">
      <span className="money text-muted-foreground w-10 shrink-0 text-xs">{ddmm(t.date)}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-snug font-medium break-words">
          {t.description || categories.get(t.category_id)?.name || 'Sem descrição'}
        </p>
        <p className="text-muted-foreground mt-0.5 truncate text-xs">
          {[categories.get(t.category_id)?.name, account, t.installment_total && `${t.installment_number}/${t.installment_total}`]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className={cn('money text-sm font-medium', income && 'text-success')}>{fmt(t.amount)}</p>
        <p
          className={cn(
            'mt-0.5 text-[11px]',
            statusText === 'atrasado' ? 'text-destructive' : settled || t.paid ? 'text-muted-foreground' : 'text-warning',
          )}
        >
          {statusText}
        </p>
      </div>
    </button>
  );
}

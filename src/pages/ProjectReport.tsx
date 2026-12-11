import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { ArrowLeft, Printer } from 'lucide-react';
import { LogoMark } from '@/components/Logo';
import { useAccounts } from '@/lib/accounts';
import { useCategoryLookup } from '@/lib/categories';
import { todayISO } from '@/lib/dates';
import { DEFAULT_PROJECT_COLOR, useProjects, useProjectTransactions } from '@/lib/projects';
import { useProjectSummary } from '@/lib/projectSummary';
import type { Transaction } from '@/lib/transactions';
import { formatMoney } from '@/lib/utils';

/*
 * Relatório do projeto para imprimir / salvar em PDF (A4).
 * Sempre no visual claro do pocket, com cores fixas (não segue o tema escuro da tela):
 * Inter, neutros frios, índigo de destaque e a cor do projeto como acento.
 */

const C = {
  ink: '#1b1d24',
  text: '#3a3d47',
  muted: '#6d7180',
  faint: '#9a9eab',
  line: '#e7e9ef',
  soft: '#f5f6f9',
  primary: '#4a4fd6',
  paid: '#1b1d24',
  open: '#c58a1a',
  danger: '#c43d2f',
  success: '#1f8a5b',
};

const months = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];
const monthShort = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const br = (iso: string) => iso.split('-').reverse().join('/');
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const monthName = (m: string) => {
  const name = months[Number(m.slice(5, 7)) - 1];
  return `${name[0].toUpperCase()}${name.slice(1)} de ${m.slice(0, 4)}`;
};
const num = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const n2 = (v: number) => num.format(v);
const pct = (v: number, t: number) => (t > 0 ? `${Math.round((v / t) * 100)}%` : '—');

export function ProjectReport() {
  const { id } = useParams();
  const { data: projects } = useProjects();
  const project = projects?.find((p) => p.id === id);
  const { data } = useProjectTransactions(id);
  const s = useProjectSummary(data);
  const categories = useCategoryLookup();
  const { data: accounts } = useAccounts();
  const today = todayISO();
  const accent = project?.color ?? DEFAULT_PROJECT_COLOR;
  // O WebView do app Android não abre o diálogo de impressão
  const native = Capacitor.isNativePlatform();
  // Na tela, a folha A4 (~794px) encolhe para caber em telas estreitas; na impressão volta ao tamanho real
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const fit = () => setZoom(Math.min(1, (window.innerWidth - 24) / 794));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  // Nome do arquivo do PDF = título da página
  useEffect(() => {
    if (!project) return;
    const prev = document.title;
    document.title = `Projeto ${project.name} - ${br(today)}`;
    return () => {
      document.title = prev;
    };
  }, [project, today]);

  // Transações em ordem de data, agrupadas por mês
  const groups = useMemo(() => {
    const list = [...(data?.transactions ?? [])].sort((a, b) => a.date.localeCompare(b.date));
    const out: { month: string; rows: Transaction[]; total: number }[] = [];
    for (const t of list) {
      const m = t.date.slice(0, 7);
      let g = out[out.length - 1];
      if (g?.month !== m) out.push((g = { month: m, rows: [], total: 0 }));
      g.rows.push(t);
      g.total += t.type === 'income' ? -t.amount : t.amount;
    }
    return out;
  }, [data]);

  if (projects && !project) return <Navigate to="/projetos" replace />;
  const ready = project && data && s;
  const accountName = (id: string) => accounts?.find((a) => a.id === id)?.name ?? '';
  const first = data?.transactions.reduce<string | null>((m, t) => (!m || t.date < m ? t.date : m), null);
  const last = data?.transactions.reduce<string | null>((m, t) => (!m || t.date > m ? t.date : m), null);
  const maxCat = s?.cats[0]?.total || 1;
  const maxMonth = Math.max(1, ...(s?.months.map(([, v]) => v) ?? []));

  return (
    <div className="report-root min-h-svh" style={{ background: '#e9ebf0', color: C.ink }}>
      <style>{`
        @page { size: A4; margin: 14mm 12mm 16mm; }
        @media print {
          html, body { background: #fff !important; }
          .report-root { background: #fff !important; }
          .report-toolbar { display: none !important; }
          .report-paper { zoom: 1 !important; box-shadow: none !important; margin: 0 !important; padding: 0 !important; width: auto !important; border-radius: 0 !important; }
        }
        .report-root, .report-root * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .report-paper .avoid, .report-paper tbody { break-inside: avoid; }
        .report-paper thead { display: table-header-group; }
        .report-paper tfoot { display: table-row-group; }
        .report-paper tr { break-inside: avoid; }
        .report-paper .num { font-variant-numeric: tabular-nums; }
      `}</style>

      <div
        className="report-toolbar sticky top-0 z-10 flex items-center gap-3 border-b bg-white/90 px-5 py-3 backdrop-blur"
        style={{ borderColor: C.line }}
      >
        <Link to={`/projetos/${id}`} className="flex items-center gap-1.5 text-sm" style={{ color: C.muted }}>
          <ArrowLeft className="size-4" />
          Voltar
        </Link>
        <span className="hidden text-sm md:inline" style={{ color: C.faint }}>
          Prévia do PDF · no diálogo de impressão escolha “Salvar como PDF”
        </span>
        {native && (
          <span className="ml-auto text-right text-xs" style={{ color: C.muted }}>
            Para salvar o PDF, abra o pocket no navegador.
          </span>
        )}
        {!native && (
          <button
            type="button"
            disabled={!ready}
            onClick={() => window.print()}
            className="ml-auto flex h-9 items-center gap-2 rounded-md px-4 text-sm font-medium whitespace-nowrap text-white disabled:opacity-50"
            style={{ background: C.primary }}
          >
            <Printer className="size-4" />
            <span className="hidden md:inline">Imprimir / salvar PDF</span>
            <span className="md:hidden">Salvar PDF</span>
          </button>
        )}
      </div>

      <div
        className="report-paper mx-auto my-3 md:my-8 rounded-sm bg-white text-[12px] leading-[1.45] shadow-[0_1px_3px_rgba(16,18,27,.08),0_12px_40px_rgba(16,18,27,.08)]"
        style={{
          zoom,
          width: '210mm',
          minHeight: '297mm',
          padding: '14mm 12mm 16mm',
        }}
      >
        {!ready ? (
          <div className="h-[200mm] animate-pulse rounded" style={{ background: C.soft }} />
        ) : (
          <>
            {/* Cabeçalho */}
            <header className="flex items-center justify-between pb-4" style={{ borderBottom: `1px solid ${C.line}` }}>
              <div className="flex items-center gap-2">
                <LogoMark className="size-6" />
                <span className="text-[15px] font-semibold tracking-tight">pocket</span>
              </div>
              <div className="text-right text-[11px]" style={{ color: C.muted }}>
                Relatório de projeto
                <br />
                gerado em {br(today)}
              </div>
            </header>

            {/* Título */}
            <section className="avoid mt-7 flex gap-4">
              <div className="w-1.5 shrink-0 rounded-full" style={{ background: accent }} />
              <div className="min-w-0">
                <p className="text-[10px] font-semibold tracking-[0.12em] uppercase" style={{ color: C.faint }}>
                  Projeto{project.archived ? ' · arquivado' : ''}
                </p>
                <h1 className="mt-1 text-[28px] leading-[1.15] font-semibold tracking-[-0.02em]">{project.name}</h1>
                {project.description && (
                  <p className="mt-1.5 max-w-[140mm] text-[12.5px]" style={{ color: C.text }}>
                    {project.description}
                  </p>
                )}
                <p className="mt-2 text-[11px]" style={{ color: C.muted }}>
                  {s.count} {s.count === 1 ? 'transação' : 'transações'}
                  {first && last && ` · ${first === last ? br(first) : `${br(first)} a ${br(last)}`}`}
                </p>
              </div>
            </section>

            {/* Números */}
            <section className="avoid mt-7 grid grid-cols-4 gap-3">
              <Kpi label="Total gasto" value={`R$ ${n2(s.expense)}`} big />
              <Kpi label="Pago" value={n2(s.settled)} hint={`${pct(s.settled, s.expense)} do total`} dot={C.paid} />
              <Kpi
                label="A pagar"
                value={n2(s.open)}
                hint={s.overdue > 0 ? `${n2(s.overdue)} atrasado` : `${pct(s.open, s.expense)} do total`}
                hintColor={s.overdue > 0 ? C.danger : undefined}
                dot={C.open}
              />
              <Kpi
                label="Receitas"
                value={s.income ? n2(s.income) : '—'}
                hint={s.income ? (s.income > s.received ? `${n2(s.income - s.received)} a receber` : 'tudo recebido') : 'nenhuma'}
              />
            </section>
            {s.expense > 0 && (
              <div className="avoid mt-4">
                <div className="flex h-2.5 gap-[3px] overflow-hidden rounded-full">
                  {s.settled > 0 && (
                    <div
                      style={{
                        width: `${(s.settled / s.expense) * 100}%`,
                        background: C.paid,
                      }}
                    />
                  )}
                  {s.open > 0.004 && (
                    <div
                      style={{
                        width: `${(s.open / s.expense) * 100}%`,
                        background: C.open,
                      }}
                    />
                  )}
                </div>
                <div className="mt-1.5 flex justify-between text-[10.5px]" style={{ color: C.muted }}>
                  <span>{pct(s.settled, s.expense)} pago</span>
                  <span>{pct(s.open, s.expense)} a pagar</span>
                </div>
              </div>
            )}

            {/* Por categoria e mês a mês */}
            {s.cats.length > 0 && (
              <section className={`mt-8 grid gap-6 ${s.months.length > 1 ? 'grid-cols-[1.45fr_1fr]' : 'grid-cols-1'}`}>
                <div className="avoid">
                  <SectionTitle>Por categoria</SectionTitle>
                  <table className="mt-2 w-full border-collapse">
                    <tbody>
                      {s.cats.map((c) => (
                        <tr key={c.id} style={{ borderTop: `1px solid ${C.line}` }}>
                          <td className="py-2 pr-3 align-top">
                            <div className="flex items-center gap-2">
                              <span className="size-2 shrink-0 rounded-full" style={{ background: c.color }} />
                              <span className="font-medium">{c.name}</span>
                            </div>
                            {(c.subs.length > 1 || c.subs[0]?.[0] !== c.name) && (
                              <p className="mt-0.5 pl-4 text-[10.5px]" style={{ color: C.muted }}>
                                {c.subs.map(([n]) => n).join(', ')}
                              </p>
                            )}
                            <div className="mt-1.5 ml-4 h-1 rounded-full" style={{ background: C.soft }}>
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${(c.total / maxCat) * 100}%`,
                                  background: c.color,
                                }}
                              />
                            </div>
                          </td>
                          <td className="num w-10 py-2 pr-3 text-right align-top text-[11px]" style={{ color: C.muted }}>
                            {pct(c.total, s.expense)}
                          </td>
                          <td className="num w-24 py-2 text-right align-top">
                            <span className="font-semibold">{n2(c.total)}</span>
                            {c.settled < c.total - 0.004 && (
                              <p className="text-[10px]" style={{ color: C.open }}>
                                {n2(c.total - c.settled)} a pagar
                              </p>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {s.months.length > 1 && (
                  <div className="avoid">
                    <SectionTitle>Mês a mês</SectionTitle>
                    <div className="mt-3 flex h-[150px] items-end gap-2 pb-0.5" style={{ borderBottom: `1px solid ${C.line}` }}>
                      {s.months.map(([m, v]) => (
                        <div key={m} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1">
                          <span className="num text-[9.5px]" style={{ color: C.muted }}>
                            {v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')}k` : Math.round(v)}
                          </span>
                          <div
                            className="w-full max-w-[26px] rounded-t-[3px]"
                            style={{
                              height: Math.max(3, (v / maxMonth) * 110),
                              background: accent,
                            }}
                          />
                        </div>
                      ))}
                    </div>
                    <div className="mt-1 flex gap-2">
                      {s.months.map(([m]) => (
                        <span key={m} className="flex-1 text-center text-[9.5px]" style={{ color: C.muted }}>
                          {monthShort[Number(m.slice(5, 7)) - 1]}/{m.slice(2, 4)}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Transações */}
            <section className="mt-9">
              <SectionTitle>Transações</SectionTitle>
              {groups.length === 0 ? (
                <p className="mt-3 text-[12px]" style={{ color: C.muted }}>
                  Nenhuma transação neste projeto.
                </p>
              ) : (
                <table className="mt-2 w-full border-collapse">
                  <thead>
                    <tr className="text-left text-[9.5px] font-semibold tracking-[0.08em] uppercase" style={{ color: C.faint }}>
                      <th className="w-12 py-2 pr-2 font-semibold">Data</th>
                      <th className="py-2 pr-2 font-semibold">Descrição</th>
                      <th className="w-[38mm] py-2 pr-2 font-semibold">Categoria</th>
                      <th className="w-[26mm] py-2 pr-2 font-semibold">Conta</th>
                      <th className="w-[20mm] py-2 pr-2 font-semibold">Situação</th>
                      <th className="w-[24mm] py-2 text-right font-semibold">Valor</th>
                    </tr>
                  </thead>
                  {groups.map((g) => (
                    <tbody key={g.month}>
                      <tr>
                        <td
                          colSpan={5}
                          className="pt-3 pb-1.5 text-[11px] font-semibold"
                          style={{ borderBottom: `1px solid ${C.ink}` }}
                        >
                          {monthName(g.month)}
                        </td>
                        <td
                          className="num pt-3 pb-1.5 text-right text-[11px] font-semibold"
                          style={{ borderBottom: `1px solid ${C.ink}` }}
                        >
                          {n2(g.total)}
                        </td>
                      </tr>
                      {g.rows.map((t) => {
                        const sub = categories.get(t.category_id);
                        const parent = categories.parentOf(sub) ?? sub;
                        const income = t.type === 'income';
                        const settled = data.isSettled(t);
                        const st = income
                          ? t.paid
                            ? { label: 'Recebido', color: C.success }
                            : { label: 'A receber', color: C.open }
                          : settled
                            ? { label: 'Pago', color: C.muted }
                            : !t.invoice_month && t.date < today
                              ? { label: 'Atrasado', color: C.danger }
                              : {
                                  label: t.invoice_month
                                    ? `Fatura ${monthShort[Number(t.invoice_month.slice(5, 7)) - 1]}`
                                    : 'A pagar',
                                  color: C.open,
                                };
                        return (
                          <tr key={t.id} style={{ borderBottom: `1px solid ${C.line}` }}>
                            <td className="num py-[7px] pr-2 align-top" style={{ color: C.muted }}>
                              {ddmm(t.date)}
                            </td>
                            <td className="py-[7px] pr-2 align-top font-medium">
                              {t.description || sub?.name || 'Sem descrição'}
                              {t.installment_total && (
                                <span className="num ml-1.5 text-[10px] font-normal" style={{ color: C.faint }}>
                                  {t.installment_number}/{t.installment_total}
                                </span>
                              )}
                            </td>
                            <td className="py-[7px] pr-2 align-top">
                              <span className="flex items-start gap-1.5">
                                <span
                                  className="mt-[5px] size-1.5 shrink-0 rounded-full"
                                  style={{
                                    background: categories.colorOf(parent),
                                  }}
                                />
                                <span style={{ color: C.text }}>{sub?.name ?? '—'}</span>
                              </span>
                            </td>
                            <td className="py-[7px] pr-2 align-top" style={{ color: C.text }}>
                              {accountName(t.account_id)}
                            </td>
                            <td className="py-[7px] pr-2 align-top">
                              <span className="text-[10.5px] font-medium" style={{ color: st.color }}>
                                {st.label}
                              </span>
                            </td>
                            <td
                              className="num py-[7px] text-right align-top font-semibold"
                              style={{ color: income ? C.success : C.ink }}
                            >
                              {income ? '+' : ''}
                              {n2(t.amount)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  ))}
                  <tfoot>
                    <tr className="avoid">
                      <td colSpan={5} className="pt-3 text-right text-[11px]" style={{ color: C.muted }}>
                        Total gasto
                      </td>
                      <td className="num pt-3 text-right text-[13px] font-semibold">{formatMoney(s.expense)}</td>
                    </tr>
                  </tfoot>
                </table>
              )}
            </section>

            <footer
              className="avoid mt-10 flex items-center justify-between pt-3 text-[10px]"
              style={{ borderTop: `1px solid ${C.line}`, color: C.faint }}
            >
              <span>No cartão, uma compra conta como paga quando a fatura dela foi paga.</span>
              <span>pocket · {br(today)}</span>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-[10px] font-semibold tracking-[0.12em] uppercase" style={{ color: C.faint }}>
      {children}
    </h2>
  );
}

function Kpi({
  label,
  value,
  hint,
  hintColor,
  big,
  dot,
}: {
  label: string;
  value: string;
  hint?: string;
  hintColor?: string;
  big?: boolean;
  dot?: string;
}) {
  return (
    <div className="rounded-lg px-3.5 py-3" style={{ background: big ? C.ink : C.soft, color: big ? '#fff' : C.ink }}>
      <p className="flex items-center gap-1.5 text-[10.5px]" style={{ color: big ? '#b9bcc8' : C.muted }}>
        {dot && <span className="size-2 rounded-[2px]" style={{ background: dot }} />}
        {label}
      </p>
      <p className={`num mt-1 font-semibold tracking-[-0.01em] ${big ? 'text-[19px]' : 'text-[16px]'}`}>{value}</p>
      {hint && (
        <p className="mt-0.5 text-[10.5px]" style={{ color: hintColor ?? (big ? '#b9bcc8' : C.muted) }}>
          {hint}
        </p>
      )}
    </div>
  );
}

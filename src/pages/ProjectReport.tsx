import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { ArrowLeft, Printer } from 'lucide-react';
import { LogoMark } from '@/components/Logo';
import { useAccounts } from '@/lib/accounts';
import { todayISO } from '@/lib/dates';
import { DEFAULT_PROJECT_COLOR, useProjects, useProjectTransactions } from '@/lib/projects';
import { useProjectSummary } from '@/lib/projectSummary';

/*
 * Relatório do projeto para imprimir / salvar em PDF (A4).
 * Sempre claro, com cores fixas (não segue o tema escuro da tela): neutros no estilo iOS,
 * cartões de cantos arredondados com contorno fino, e a cor do projeto como único acento.
 */

const C = {
  ink: '#1c1c1e',
  text: '#3a3a3c',
  muted: '#6e6e73',
  faint: '#8e8e93',
  line: '#e5e5ea',
  hair: '#efeff4',
  soft: '#f5f5f7',
  paid: '#1c1c1e',
  open: '#e8890c',
  danger: '#d70015',
  success: '#248a3d',
};

/** Selos de situação: texto + fundo bem claro do mesmo tom */
const tones = {
  neutral: { fg: '#636366', bg: '#f2f2f7' },
  open: { fg: '#a75a00', bg: '#fff3e0' },
  invoice: { fg: '#0a58ca', bg: '#eaf2ff' },
  danger: { fg: '#c40012', bg: '#ffecec' },
  success: { fg: '#1d7a35', bg: '#e8f6ec' },
} as const;
type Tone = keyof typeof tones;

/** Cor do projeto clareada (fundo da capa, trilhos das barras) */
const tint = (color: string, pct: number) => `color-mix(in srgb, ${color} ${pct}%, white)`;

const monthShort = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const br = (iso: string) => iso.split('-').reverse().join('/');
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

  // Gastos por conta e contagem por situação (widgets do relatório)
  const extra = useMemo(() => {
    const byAccount = new Map<string, { total: number; count: number }>();
    const status = { paid: 0, invoice: 0, open: 0, overdue: 0, income: 0 };
    for (const t of data?.transactions ?? []) {
      if (t.type === 'income') {
        status.income++;
        continue;
      }
      const a = byAccount.get(t.account_id) ?? { total: 0, count: 0 };
      a.total += t.amount;
      a.count++;
      byAccount.set(t.account_id, a);
      if (data!.isSettled(t)) status.paid++;
      else if (t.invoice_month) status.invoice++;
      else if (t.date < today) status.overdue++;
      else status.open++;
    }
    const accountsList = [...byAccount.entries()].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.total - a.total);
    return { accounts: accountsList, status };
  }, [data, today]);

  if (projects && !project) return <Navigate to="/projetos" replace />;
  const ready = project && data && s;
  const first = data?.transactions.reduce<string | null>((m, t) => (!m || t.date < m ? t.date : m), null);
  const last = data?.transactions.reduce<string | null>((m, t) => (!m || t.date > m ? t.date : m), null);
  const maxCat = s?.cats[0]?.total || 1;
  const maxMonth = Math.max(1, ...(s?.months.map(([, v]) => v) ?? []));
  const avgMonth = s && s.months.length ? s.expense / s.months.length : 0;
  const peak = s?.months.reduce<[string, number] | null>((m, x) => (!m || x[1] > m[1] ? x : m), null);
  const k = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')}k` : String(Math.round(v)));

  return (
    <div className="report-root min-h-svh" style={{ background: '#e8e8ed', color: C.ink }}>
      <style>{`
        @page { size: A4; margin: 12mm 12mm 14mm; }
        @media print {
          html, body { background: #fff !important; }
          .report-root { background: #fff !important; }
          .report-toolbar { display: none !important; }
          .report-paper { zoom: 1 !important; box-shadow: none !important; margin: 0 !important; padding: 0 !important; width: auto !important; min-height: 0 !important; border-radius: 0 !important; }
        }
        .report-root, .report-root * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .report-paper { font-feature-settings: 'cv11', 'ss01', 'ss03'; }
        .report-paper .avoid { break-inside: avoid; }
        .report-paper thead { display: table-header-group; }
        .report-paper tfoot { display: table-row-group; }
        .report-paper tr { break-inside: avoid; }
        .report-paper .month-row { break-after: avoid; }
        .report-paper .num { font-variant-numeric: tabular-nums; }
        .report-paper .tx tbody tr.row td { border-top: 1px solid ${C.hair}; }
        .report-paper .tx tbody tr.month-row + tr.row td { border-top: 0; }
      `}</style>

      <div
        className="report-toolbar sticky top-0 z-10 flex items-center gap-3 border-b bg-white/85 px-5 py-3 backdrop-blur-xl"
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
            className="ml-auto flex h-9 items-center gap-2 rounded-full px-4 text-sm font-medium whitespace-nowrap text-white disabled:opacity-50"
            style={{ background: C.ink }}
          >
            <Printer className="size-4" />
            <span className="hidden md:inline">Imprimir / salvar PDF</span>
            <span className="md:hidden">Salvar PDF</span>
          </button>
        )}
      </div>

      <div
        className="report-paper mx-auto my-3 rounded-[6px] bg-white text-[11.5px] leading-[1.45] shadow-[0_1px_2px_rgba(0,0,0,.06),0_16px_48px_rgba(0,0,0,.10)] md:my-8"
        style={{ zoom, width: '210mm', minHeight: '297mm', padding: '12mm 12mm 14mm' }}
      >
        {!ready ? (
          <div className="h-[200mm] animate-pulse rounded-[14px]" style={{ background: C.soft }} />
        ) : (
          <>
            {/* Cabeçalho */}
            <header className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <LogoMark className="size-[22px]" />
                <span className="text-[14px] font-semibold tracking-[-0.01em]">pocket</span>
              </div>
              <div className="flex items-center gap-2 text-[10px]" style={{ color: C.muted }}>
                <span className="rounded-full px-2.5 py-[3px] font-medium" style={{ background: C.soft, color: C.text }}>
                  Relatório de projeto
                </span>
                <span>gerado em {br(today)}</span>
              </div>
            </header>

            {/* Capa */}
            <section
              className="avoid relative mt-5 overflow-hidden rounded-[16px] px-7 py-6"
              style={{ background: `linear-gradient(135deg, ${tint(accent, 14)} 0%, ${tint(accent, 4)} 70%)`, border: `1px solid ${tint(accent, 22)}` }}
            >
              <div
                className="absolute -top-16 -right-10 size-56 rounded-full"
                style={{ background: `radial-gradient(circle, ${tint(accent, 28)} 0%, transparent 70%)` }}
              />
              <div className="relative">
                <p className="flex items-center gap-2 text-[9.5px] font-semibold tracking-[0.14em] uppercase" style={{ color: C.muted }}>
                  <span className="size-2 rounded-full" style={{ background: accent }} />
                  Projeto{project.archived ? ' · arquivado' : ''}
                </p>
                <h1 className="mt-2 text-[30px] leading-[1.1] font-bold tracking-[-0.025em]">{project.name}</h1>
                {project.description && (
                  <p className="mt-2 max-w-[140mm] text-[12px] leading-[1.5]" style={{ color: C.text }}>
                    {project.description}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {first && last && <Pill>{first === last ? br(first) : `${br(first)} → ${br(last)}`}</Pill>}
                  <Pill>
                    {s.count} {s.count === 1 ? 'transação' : 'transações'}
                  </Pill>
                  {s.cats.length > 0 && (
                    <Pill>
                      {s.cats.length} {s.cats.length === 1 ? 'categoria' : 'categorias'}
                    </Pill>
                  )}
                  {s.months.length > 1 && <Pill>{s.months.length} meses</Pill>}
                </div>
              </div>
            </section>

            {/* Números */}
            <section className="avoid mt-4 grid grid-cols-[1.25fr_2fr] gap-3">
              <div className="flex flex-col justify-between rounded-[14px] px-5 py-4 text-white" style={{ background: C.ink }}>
                <div>
                  <p className="text-[10px] font-medium" style={{ color: '#aeaeb2' }}>
                    Total gasto
                  </p>
                  <p className="num mt-1 text-[24px] leading-tight font-bold tracking-[-0.02em]">
                    <span className="mr-1 text-[13px] font-semibold" style={{ color: '#aeaeb2' }}>
                      R$
                    </span>
                    {n2(s.expense)}
                  </p>
                </div>
                {s.expense > 0 && (
                  <div className="mt-4">
                    <div className="flex h-[6px] gap-[2px] overflow-hidden rounded-full" style={{ background: '#3a3a3c' }}>
                      {s.settled > 0 && <div className="rounded-full bg-white" style={{ width: `${(s.settled / s.expense) * 100}%` }} />}
                      {s.open > 0.004 && <div className="rounded-full" style={{ width: `${(s.open / s.expense) * 100}%`, background: C.open }} />}
                    </div>
                    <div className="mt-1.5 flex justify-between text-[9.5px]" style={{ color: '#aeaeb2' }}>
                      <span>{pct(s.settled, s.expense)} pago</span>
                      <span>{pct(s.open, s.expense)} a pagar</span>
                    </div>
                  </div>
                )}
              </div>
              <div className="grid grid-cols-3 overflow-hidden rounded-[14px]" style={{ border: `1px solid ${C.line}` }}>
                <Kpi label="Pago" dot={C.paid} value={n2(s.settled)} hint={`${pct(s.settled, s.expense)} do total`} />
                <Kpi
                  label="A pagar"
                  dot={C.open}
                  value={n2(s.open)}
                  hint={s.overdue > 0 ? `${n2(s.overdue)} atrasado` : `${pct(s.open, s.expense)} do total`}
                  hintTone={s.overdue > 0 ? 'danger' : undefined}
                  divider
                />
                <Kpi
                  label="Receitas"
                  dot={C.success}
                  value={s.income ? n2(s.income) : '—'}
                  hint={s.income ? (s.income > s.received ? `${n2(s.income - s.received)} a receber` : 'tudo recebido') : 'nenhuma'}
                  divider
                />
              </div>
            </section>

            {/* Por categoria + coluna com conta e situação */}
            {s.cats.length > 0 && (
              <section className="mt-4 grid grid-cols-[1.55fr_1fr] items-start gap-3">
                <Card title="Por categoria" right={`${s.cats.length} ${s.cats.length === 1 ? 'categoria' : 'categorias'}`}>
                  {/* Composição: uma barra com a fatia de cada categoria */}
                  <div className="px-4 pt-3 pb-1">
                    <div className="flex h-2.5 gap-[2px] overflow-hidden rounded-full">
                      {s.cats.map((c) => (
                        <div key={c.id} style={{ width: `${(c.total / s.expense) * 100}%`, background: c.color }} />
                      ))}
                    </div>
                  </div>
                  <table className="w-full border-collapse">
                    <tbody>
                      {s.cats.map((c, i) => (
                        <tr key={c.id} style={{ borderTop: i ? `1px solid ${C.hair}` : undefined }}>
                          <td className="py-2.5 pr-3 pl-4 align-top">
                            <div className="flex items-center gap-2.5">
                              <span
                                className="flex size-[18px] shrink-0 items-center justify-center rounded-[5px]"
                                style={{ background: tint(c.color, 16) }}
                              >
                                <span className="size-[7px] rounded-full" style={{ background: c.color }} />
                              </span>
                              <span className="min-w-0 truncate font-semibold">{c.name}</span>
                              <span className="text-[9.5px]" style={{ color: C.faint }}>
                                {c.count}×
                              </span>
                            </div>
                            {(c.subs.length > 1 || c.subs[0]?.[0] !== c.name) && (
                              <p className="mt-0.5 pl-[28px] text-[9.5px] leading-[1.4]" style={{ color: C.muted }}>
                                {c.subs.map(([n]) => n).join(' · ')}
                              </p>
                            )}
                            <div className="mt-1.5 ml-[28px] h-[5px] rounded-full" style={{ background: C.soft }}>
                              <div className="h-full rounded-full" style={{ width: `${(c.total / maxCat) * 100}%`, background: c.color }} />
                            </div>
                          </td>
                          <td className="w-11 py-2.5 pr-2 text-right align-top">
                            <span className="num rounded-full px-1.5 py-[1px] text-[9.5px] font-medium" style={{ background: C.soft, color: C.text }}>
                              {pct(c.total, s.expense)}
                            </span>
                          </td>
                          <td className="num w-24 py-2.5 pr-4 text-right align-top">
                            <span className="font-semibold">{n2(c.total)}</span>
                            {c.settled < c.total - 0.004 && (
                              <p className="text-[9.5px]" style={{ color: tones.open.fg }}>
                                {n2(c.total - c.settled)} a pagar
                              </p>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Card>

                <div className="grid gap-3">
                  {extra.accounts.length > 0 && (
                    <Card title="Por conta" right={`${extra.accounts.length} ${extra.accounts.length === 1 ? 'conta' : 'contas'}`}>
                      {extra.accounts.map((a, i) => {
                        const acc = accounts?.find((x) => x.id === a.id);
                        return (
                          <div key={a.id} className="px-4 py-2.5" style={{ borderTop: i ? `1px solid ${C.hair}` : undefined }}>
                            <div className="flex items-baseline gap-2">
                              <span className="size-[7px] shrink-0 translate-y-[-1px] rounded-full" style={{ background: acc?.color ?? C.faint }} />
                              <span className="min-w-0 flex-1 truncate font-semibold">{acc?.name ?? 'Conta'}</span>
                              <span className="num font-semibold">{n2(a.total)}</span>
                            </div>
                            <div className="mt-1 flex items-center gap-2 pl-[15px]">
                              <div className="h-[4px] flex-1 rounded-full" style={{ background: C.soft }}>
                                <div
                                  className="h-full rounded-full"
                                  style={{ width: `${(a.total / (extra.accounts[0].total || 1)) * 100}%`, background: acc?.color ?? C.faint }}
                                />
                              </div>
                              <span className="num text-[9px]" style={{ color: C.muted }}>
                                {a.count}× · {pct(a.total, s.expense)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </Card>
                  )}

                  <Card title="Situação" right="lançamentos">
                    <div className="grid grid-cols-2">
                      {(
                        [
                          ['Pagos', extra.status.paid, 'neutral'],
                          ['Em fatura', extra.status.invoice, 'invoice'],
                          ['A pagar', extra.status.open, 'open'],
                          ['Atrasados', extra.status.overdue, 'danger'],
                        ] as const
                      ).map(([label, n, tone], i) => (
                        <div
                          key={label}
                          className="px-4 py-2.5"
                          style={{
                            borderLeft: i % 2 ? `1px solid ${C.hair}` : undefined,
                            borderTop: i > 1 ? `1px solid ${C.hair}` : undefined,
                          }}
                        >
                          <Badge tone={n > 0 ? tone : 'neutral'}>{label}</Badge>
                          <p className="num mt-1 text-[16px] font-bold tracking-[-0.015em]" style={{ color: n > 0 ? C.ink : C.faint }}>
                            {n}
                          </p>
                        </div>
                      ))}
                    </div>
                    {extra.status.income > 0 && (
                      <p className="px-4 py-2 text-[9.5px]" style={{ borderTop: `1px solid ${C.hair}`, color: C.muted }}>
                        + {extra.status.income} {extra.status.income === 1 ? 'receita' : 'receitas'} ·{' '}
                        {s.income > s.received ? `${n2(s.income - s.received)} a receber` : 'tudo recebido'}
                      </p>
                    )}
                  </Card>
                </div>
              </section>
            )}

            {/* Mês a mês: largura toda */}
            {s.months.length > 1 && (
              <section className="mt-3">
                <Card title="Mês a mês" right="despesas por mês da compra">
                  <div className="grid grid-cols-[1fr_44mm]">
                    <div className="px-4 pt-4 pb-3">
                      <div className="relative h-[150px]">
                        {[0.25, 0.5, 0.75, 1].map((f) => (
                          <div key={f} className="absolute inset-x-0" style={{ bottom: `${f * 120}px`, borderTop: `1px dashed ${C.line}` }} />
                        ))}
                        <div className="absolute inset-0 flex items-end gap-3" style={{ borderBottom: `1px solid ${C.line}` }}>
                          {s.months.map(([m, v]) => {
                            const top = peak?.[0] === m;
                            return (
                              <div key={m} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1">
                                <span className="num text-[9px] font-medium" style={{ color: top ? C.ink : C.faint }}>
                                  {k(v)}
                                </span>
                                <div
                                  className="w-full max-w-[34px] rounded-t-[6px]"
                                  style={{ height: Math.max(3, (v / maxMonth) * 120), background: top ? accent : tint(accent, 45) }}
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>
                      <div className="mt-1.5 flex gap-3">
                        {s.months.map(([m]) => (
                          <span key={m} className="flex-1 text-center text-[9px]" style={{ color: C.muted }}>
                            {monthShort[Number(m.slice(5, 7)) - 1]}/{m.slice(2, 4)}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-col" style={{ borderLeft: `1px solid ${C.hair}` }}>
                      <Stat label="Média por mês" value={n2(avgMonth)} />
                      {peak && (
                        <Stat
                          label={`Maior mês · ${monthShort[Number(peak[0].slice(5, 7)) - 1]}/${peak[0].slice(2, 4)}`}
                          value={n2(peak[1])}
                          dot={accent}
                        />
                      )}
                      <Stat label="Meses com gasto" value={String(s.months.length)} last />
                    </div>
                  </div>
                </Card>
              </section>
            )}

            <footer className="avoid mt-5 flex items-center justify-between gap-4 text-[9px]" style={{ color: C.faint }}>
              <span className="flex items-center gap-1.5">
                <span className="inline-block size-1 rounded-full" style={{ background: C.faint }} />
                No cartão, uma compra conta como paga quando a fatura dela foi paga.
              </span>
              <span className="flex items-center gap-1.5">
                <LogoMark className="size-3" />
                pocket · {br(today)}
              </span>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}

function Pill({ children }: { children: React.ReactNode }) {
  return (
    <span
      className="num rounded-full bg-white/80 px-2.5 py-[3px] text-[10px] font-medium"
      style={{ color: C.text, boxShadow: `inset 0 0 0 1px ${C.line}` }}
    >
      {children}
    </span>
  );
}

function Badge({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  const t = tones[tone];
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-[7px] py-[1.5px] text-[9px] font-semibold whitespace-nowrap"
      style={{ background: t.bg, color: t.fg }}
    >
      <span className="size-[5px] rounded-full" style={{ background: t.fg }} />
      {children}
    </span>
  );
}

function Stat({ label, value, dot, last }: { label: string; value: string; dot?: string; last?: boolean }) {
  return (
    <div className="flex-1 px-4 py-3" style={{ borderBottom: last ? undefined : `1px solid ${C.hair}` }}>
      <p className="flex items-center gap-1.5 text-[9.5px]" style={{ color: C.muted }}>
        {dot && <span className="size-[6px] rounded-full" style={{ background: dot }} />}
        {label}
      </p>
      <p className="num mt-0.5 text-[14px] font-bold tracking-[-0.01em]">{value}</p>
    </div>
  );
}

function Card({ title, right, children }: { title: string; right?: string; children: React.ReactNode }) {
  return (
    <div className="avoid overflow-hidden rounded-[14px]" style={{ border: `1px solid ${C.line}` }}>
      <div className="flex items-baseline justify-between px-4 py-2.5" style={{ background: C.soft, borderBottom: `1px solid ${C.line}` }}>
        <h2 className="text-[11px] font-semibold">{title}</h2>
        {right && (
          <span className="text-[9.5px]" style={{ color: C.muted }}>
            {right}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

function Kpi({
  label,
  value,
  hint,
  hintTone,
  dot,
  divider,
}: {
  label: string;
  value: string;
  hint?: string;
  hintTone?: Tone;
  dot?: string;
  divider?: boolean;
}) {
  return (
    <div className="px-4 py-3.5" style={{ borderLeft: divider ? `1px solid ${C.line}` : undefined }}>
      <p className="flex items-center gap-1.5 text-[10px] font-medium" style={{ color: C.muted }}>
        {dot && <span className="size-[7px] rounded-full" style={{ background: dot }} />}
        {label}
      </p>
      <p className="num mt-1 text-[16px] font-bold tracking-[-0.015em]">{value}</p>
      {hint && (
        <p className="mt-0.5 text-[9.5px]" style={{ color: hintTone ? tones[hintTone].fg : C.muted }}>
          {hint}
        </p>
      )}
    </div>
  );
}

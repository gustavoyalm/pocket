import { QueryIssue } from '@/components/QueryIssue';
import { useEffect, useMemo, useState } from 'react';
import { PageHeader } from '@/components/PageHeader';
import {
  MBar,
  MChip,
  MGroupLabel,
  MHeader,
  MList,
  MNote,
  MPrimaryButton,
  MStickyFooter,
  MSwitch,
  MonthStepper,
  fmt,
  monthAbbr,
} from '@/components/mobile/m';
import { useSearchParams } from 'react-router-dom';
import { currentMonth, formatMonth, shiftMonth } from '@/lib/dates';
import { limitStatus, previousLimit, useMonthLimits, usePayableHistory, useSaveMonthLimit } from '@/lib/monthLimit';
import { useIsMobile } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';

const STEP = 500;

/**
 * Ajustes · Limite do mês: o teto em R$ para as contas a pagar do mês, com sugestões,
 * a situação do mês atual, o histórico dos últimos 6 meses e o aviso de 80%.
 */
export function MonthLimit() {
  const isMobile = useIsMobile();
  // Cada mês tem o seu limite: ?mes=YYYY-MM escolhe o mês (padrão: o atual)
  const [params, setParams] = useSearchParams();
  const month = /^\d{4}-\d{2}$/.test(params.get('mes') ?? '') ? params.get('mes')! : currentMonth();
  const setMonth = (m: string) => setParams(m === currentMonth() ? {} : { mes: m }, { replace: true });

  const { data: limits, isLoading } = useMonthLimits();
  const save = useSaveMonthLimit();
  const { rows: history, error: historyError, retry } = usePayableHistory(month);
  const [limit, setLimit] = useState<number | null>(null);
  const [alert80, setAlert80] = useState(true);
  const [saved, setSaved] = useState(false);

  const savedLimit = limits?.byMonth[month] ?? null;
  const prev = limits ? previousLimit(limits.byMonth, month) : null;

  const done = history.filter((h) => h.payable !== null);
  const now = history[5];
  const last3 = history.slice(2, 5).filter((h) => h.payable);
  const avg3 = last3.length ? Math.round(last3.reduce((s, h) => s + h.payable!, 0) / last3.length / 100) * 100 : null;
  const income80 = now.income ? Math.round((now.income * 0.8) / 100) * 100 : null;

  // Trocou de mês: recomeça pelo valor daquele mês
  useEffect(() => {
    setLimit(null);
    setSaved(false);
  }, [month]);

  // Valor inicial: o salvo do mês; sem limite, o do mês anterior; sem nenhum, a média de 3 meses arredondada
  useEffect(() => {
    if (!limits || limit !== null) return;
    setAlert80(limits.alert80);
    if (savedLimit) setLimit(savedLimit);
    else if (prev) setLimit(prev.limit);
    else if (avg3) setLimit(Math.ceil(avg3 / 1000) * 1000);
  }, [limits, savedLimit, prev, avg3, limit]);

  const L = limit ?? 0;
  const suggestions = useMemo(() => {
    const list: [string, number][] = [];
    if (prev) list.push([`Igual a ${monthAbbr(prev.month)}`, prev.limit]);
    if (avg3) list.push(['Média de 3 meses', avg3]);
    if (income80) list.push(['80% das receitas', income80]);
    if (avg3) list.push(['Redondo', Math.ceil(avg3 / 1000) * 1000]);
    return list.filter(([, v], i) => list.findIndex(([, w]) => w === v) === i);
  }, [prev, avg3, income80]);

  const status = L > 0 && now.payable !== null ? limitStatus(L, now.payable, month) : null;
  const over = status && status.ratio > 1;
  const ahead = status && !over && !status.onPace;
  const tone = over ? 'var(--destructive)' : ahead ? 'var(--warning)' : undefined;

  // Limite de cada mês do histórico (o selecionado usa o valor em edição)
  const limitOf = (m: string) => (m === month ? L : (limits?.byMonth[m] ?? 0));
  const maxV = Math.max(L, ...done.map((h) => Math.max(h.payable!, limitOf(h.month)))) * 1.08 || 1;
  const withLimit = done.filter((h) => limitOf(h.month) > 0);
  const overCount = withLimit.filter((h) => h.payable! > limitOf(h.month)).length;
  const dirty = !!limits && (L !== (savedLimit ?? 0) || alert80 !== limits.alert80);
  const mName = formatMonth(month).split(' ')[0];

  async function onSave() {
    if (L <= 0) return;
    await save.mutateAsync({ month, limit: L, alert80 });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  async function onRemove() {
    await save.mutateAsync({ month, limit: null, alert80 });
    setLimit(null);
  }

  const body = (
    <>
      <MNote className="mx-5 -mt-1 mb-4">
        Teto para as contas a pagar do mês: faturas que vencem no mês e contas fora do cartão. Cada mês tem o seu limite.
      </MNote>
      {!isLoading && !savedLimit && (
        <p className="text-warning mx-5 -mt-2 mb-4 text-xs font-medium">
          Sem limite salvo para {mName}
          {L > 0 ? ' — ajuste o valor e salve.' : '.'}
        </p>
      )}

      {/* Valor */}
      <div className="bg-card mx-4 mb-3 rounded-[22px] border p-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label={`Diminuir ${STEP}`}
            onClick={() => setLimit(Math.max(STEP, L - STEP))}
            className="text-foreground size-11 rounded-full bg-muted text-xl"
          >
            −
          </button>
          <p className="money flex-1 text-center text-[34px] leading-10 font-semibold tracking-[-0.02em]">
            <span className="text-muted-foreground align-[8px] text-lg font-medium">R$ </span>
            {isLoading ? '—' : fmt(L)}
          </p>
          <button
            type="button"
            aria-label={`Aumentar ${STEP}`}
            onClick={() => setLimit(L + STEP)}
            className="text-foreground size-11 rounded-full bg-muted text-xl"
          >
            +
          </button>
        </div>
        {suggestions.length > 0 && (
          <div className="mt-3.5 flex flex-wrap justify-center gap-1.5">
            {suggestions.map(([label, v]) => (
              <MChip key={label} active={L === v} onClick={() => setLimit(v)} className="text-xs">
                {label} · {v.toLocaleString('pt-BR')}
              </MChip>
            ))}
          </div>
        )}
      </div>

      {/* Mês atual */}
      <section className="bg-card mx-4 mb-3 rounded-[22px] border p-5">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[15px] font-semibold">{mName}</h2>
          {status && (
            <span className="text-sm font-semibold" style={{ color: tone }}>
              {over ? `+${Math.round((status.ratio - 1) * 100)}% acima` : `${status.freePct}% livre`}
            </span>
          )}
        </div>
        <MBar value={status?.ratio ?? 0} marker={status?.expected} color={tone} height={8} className="mt-3" />
        <div className="text-muted-foreground mt-2 flex justify-between text-xs">
          <span>{now.payable !== null ? `${fmt(now.payable)} de contas a pagar` : '—'}</span>
          {status && (
            <span>
              dia {status.day} de {status.days}
            </span>
          )}
        </div>
      </section>

      {/* Histórico */}
      <section className="bg-card mx-4 mb-3 rounded-[22px] border p-5">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[15px] font-semibold">Últimos 6 meses</h2>
          {withLimit.length > 0 && (
            <span className="text-muted-foreground text-xs">
              {overCount ? `passou em ${overCount} ${overCount > 1 ? 'meses' : 'mês'}` : 'dentro em todos'}
            </span>
          )}
        </div>
        <div className="relative mt-4 h-[120px]">
          {L > 0 && (
            <>
              <div
                className="absolute inset-x-0 border-t border-dashed border-[#8e8e93]"
                style={{ bottom: Math.round((L / maxV) * 100) }}
              />
              <span
                className="text-muted-foreground absolute right-0 text-[10px]"
                style={{ bottom: Math.round((L / maxV) * 100) + 2 }}
              >
                limite
              </span>
            </>
          )}
          <div className="absolute inset-0 grid grid-cols-6 items-end gap-2.5">
            {history.map((h, i) => {
              const lim = limitOf(h.month);
              const r = lim > 0 && h.payable !== null ? h.payable / lim : null;
              return (
                <div key={h.month} className="flex h-full flex-col items-center justify-end gap-1">
                  <span className={cn('text-[10px]', r !== null && r > 1 ? 'text-destructive' : 'text-muted-foreground')}>
                    {r !== null ? `${Math.round(r * 100)}%` : ''}
                  </span>
                  <div
                    className={cn(
                      'w-full max-w-[30px] rounded-t-[3px]',
                      r !== null && r > 1 ? 'bg-destructive' : i === 5 ? 'bg-foreground' : 'bg-input',
                    )}
                    style={{ height: h.payable ? Math.max(2, Math.round((h.payable / maxV) * 100)) : 0 }}
                  />
                </div>
              );
            })}
          </div>
        </div>
        <div className="mt-1.5 grid grid-cols-6 gap-2.5 border-t border-[var(--input)] pt-1.5">
          {history.map((h) => (
            <span key={h.month} className="text-muted-foreground text-center text-[11px]">
              {monthAbbr(h.month)}
            </span>
          ))}
        </div>
      </section>

      {/* Avisos */}
      <section className="mt-2">
        <MGroupLabel>Avisos</MGroupLabel>
        <MList variant="group">
        <div className="flex min-h-14 items-center gap-3 px-5">
          <div className="flex-1">
            <p className="text-[15px]">Avisar ao passar de 80%</p>
            <p className="text-muted-foreground text-xs">notificação no celular (em breve)</p>
          </div>
          <MSwitch on={alert80} onChange={setAlert80} label="Avisar ao passar de 80%" />
        </div>
        </MList>
      </section>
      {savedLimit && (
        <div className="px-5">
          <button
            type="button"
            onClick={onRemove}
            disabled={save.isPending}
            className="text-muted-foreground hover:text-destructive text-xs underline-offset-2 hover:underline"
          >
            Remover limite de {mName}
          </button>
        </div>
      )}
      {historyError && <QueryIssue retry={() => retry()}>Histórico indisponível.</QueryIssue>}
      {save.error && <p className="text-destructive px-5 pt-3 text-sm">Não foi possível salvar: {save.error.message}</p>}
    </>
  );

  const button = (
    <MPrimaryButton onClick={onSave} disabled={L <= 0 || save.isPending || (!dirty && !saved)}>
      {save.isPending ? 'Salvando…' : saved ? 'Limite salvo' : `Salvar limite de ${mName.toLowerCase()}`}
    </MPrimaryButton>
  );

  const stepper = <MonthStepper month={month} onChange={(d) => setMonth(shiftMonth(month, d))} />;

  if (isMobile)
    return (
      <div className="pb-20">
        <MHeader title="Limite do mês" back="/mais" right={stepper} />
        {body}
        <MStickyFooter>{button}</MStickyFooter>
      </div>
    );

  return (
    <div className="space-y-4">
      <PageHeader title="Limite do mês" />
      <div className="-mx-4 max-w-[calc(36rem+2rem)] pb-5">
        <div className="-mt-2 flex justify-end px-3">{stepper}</div>
        {body}
        <div className="px-4 pt-5">{button}</div>
      </div>
    </div>
  );
}

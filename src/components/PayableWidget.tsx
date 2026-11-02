import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatInvoice } from '@/lib/cards';
import { formatMonth } from '@/lib/dates';
import { useForecast } from '@/lib/forecast';
import { cn, formatMoney } from '@/lib/utils';

const MONTHS = 6;
const BAR = 'var(--primary)';
const CHART_HEIGHT = 96; // px da área das barras

const compact = new Intl.NumberFormat('pt-BR', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

/** Resumo de Contas a pagar para a tela inicial: quanto vence em cada um dos próximos meses. */
export function PayableWidget() {
  const { data, isLoading } = useForecast(MONTHS);
  const [hovered, setHovered] = useState<string | null>(null);
  const link = `/relatorios?r=a-pagar&meses=${MONTHS}`;

  if (isLoading || !data) return <div className="bg-muted/50 h-[214px] animate-pulse rounded-lg border" />;

  const max = Math.max(0, ...data.months.map((m) => m.payable));
  const avg = data.months.reduce((s, m) => s + m.payable, 0) / data.months.length;
  const total = data.months.reduce((s, m) => s + m.payable, 0);
  const focus = data.months.find((m) => m.month === hovered);

  return (
    <section className="bg-card rounded-lg border p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-muted-foreground text-xs">
            {focus ? `A pagar em ${formatMonth(focus.month)}` : `A pagar nos próximos ${MONTHS} meses`}
          </p>
          <p className="money mt-0.5 text-lg font-semibold">{formatMoney(focus ? focus.payable : total)}</p>
          <p className="text-muted-foreground h-4 text-[11px]">
            {focus
              ? `${focus.payableCount} ${focus.payableCount === 1 ? 'conta' : 'contas'}`
              : max > 0 && (
                  <>
                    média <span className="money">{formatMoney(avg)}</span>/mês
                  </>
                )}
          </p>
        </div>
        <Link
          to={link}
          className="text-muted-foreground hover:text-foreground text-xs underline-offset-4 hover:underline"
        >
          Detalhes
        </Link>
      </div>

      {max === 0 ? (
        <p className="text-muted-foreground py-10 text-center text-sm">Nada a pagar.</p>
      ) : (
        // Clicar numa barra abre Contas a pagar já filtrado naquele mês
        <Link
          to={hovered ? `${link}&mes=${hovered}` : link}
          className="mt-3 block"
          onMouseLeave={() => setHovered(null)}
        >
          <div className="relative flex items-end gap-1" style={{ height: CHART_HEIGHT + 16 }}>
            {/* Linha da média tracejada: meses acima dela são os mais pesados */}
            <div
              className="border-muted-foreground/40 pointer-events-none absolute inset-x-0 border-t border-dashed"
              style={{ bottom: (avg / max) * CHART_HEIGHT }}
            />
            {data.months.map((m) => {
              const heavy = m.payable > avg * 1.001;
              const active = hovered ? hovered === m.month : heavy;
              return (
                <div
                  key={m.month}
                  onMouseEnter={() => setHovered(m.month)}
                  className="flex h-full flex-1 flex-col items-center justify-end"
                >
                  <span
                    className={cn(
                      'money mb-1 text-[10px] leading-3 whitespace-nowrap',
                      active ? 'text-foreground font-medium' : 'text-muted-foreground',
                    )}
                  >
                    {m.payable > 0 ? compact.format(m.payable) : '—'}
                  </span>
                  <div
                    className="w-full rounded-t-[3px] transition-opacity"
                    style={{
                      height: Math.max((m.payable / max) * CHART_HEIGHT, m.payable > 0 ? 2 : 0),
                      backgroundColor: BAR,
                      opacity: active ? 1 : 0.35,
                    }}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-1.5 flex gap-1 border-t pt-1.5">
            {data.months.map((m) => (
              <span
                key={m.month}
                onMouseEnter={() => setHovered(m.month)}
                className={cn(
                  'flex-1 text-center text-[11px]',
                  hovered === m.month ? 'text-foreground font-medium' : 'text-muted-foreground',
                )}
              >
                {formatInvoice(m.month).split('/')[0]}
              </span>
            ))}
          </div>
        </Link>
      )}
    </section>
  );
}

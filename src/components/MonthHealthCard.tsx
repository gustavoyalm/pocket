import { useMyMonth, type Health } from '@/lib/myMonth';
import { cn } from '@/lib/utils';

/**
 * Saúde do mês: nota de 0 a 100, com o quanto cada fator valeu e por quê
 * (regras em computeHealth, em lib/myMonth).
 */
export function MonthHealthCard({ month }: { month: string }) {
  const { health, isFuture, data } = useMyMonth(month);
  return <HealthView health={health} isFuture={isFuture} loading={!data} />;
}

const levelText = {
  good: 'Saudável',
  warn: 'Atenção',
  bad: 'Apertado',
} as const;
const levelColor = {
  good: 'text-success',
  warn: 'text-warning',
  bad: 'text-destructive',
} as const;
const levelBg = {
  good: 'bg-success',
  warn: 'bg-warning',
  bad: 'bg-destructive',
} as const;

function HealthView({ health, isFuture, loading }: { health: Health | null; isFuture: boolean; loading: boolean }) {
  if (loading) return <div className="bg-muted/60 h-[300px] animate-pulse rounded-md" />;
  return (
    <section>
      <h2 className="text-[15px] font-semibold">Saúde do mês</h2>
      {!health ? (
        <p className="text-muted-foreground py-10 text-center text-sm">
          {isFuture ? 'O mês ainda não começou.' : 'Sem dados suficientes.'}
        </p>
      ) : (
        <>
          <div className="mt-2 flex items-baseline gap-2">
            <span className={cn('money text-3xl font-semibold', levelColor[health.level])}>{health.score}</span>
            <span className="text-muted-foreground text-xs">/ 100</span>
            <span className={cn('ml-auto text-sm font-medium', levelColor[health.level])}>
              {levelText[health.level]}
            </span>
          </div>
          <div className="bg-muted mt-2 h-1 overflow-hidden rounded-full" aria-hidden>
            <div className={cn('h-full rounded-full', levelBg[health.level])} style={{ width: `${health.score}%` }} />
          </div>
          <ul className="mt-5 space-y-3">
            {health.factors.map((f) => {
              const ratio = f.points / f.max;
              const tone = ratio >= 0.75 ? 'good' : ratio >= 0.4 ? 'warn' : 'bad';
              return (
                <li key={f.key}>
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium">{f.label}</span>
                    <span className="money text-muted-foreground">
                      {Math.round(f.points)}/{f.max}
                    </span>
                  </div>
                  <div className="bg-muted mt-1 h-1 overflow-hidden rounded-full" aria-hidden>
                    <div className={cn('h-full rounded-full', levelBg[tone])} style={{ width: `${ratio * 100}%` }} />
                  </div>
                  <p className="text-muted-foreground mt-0.5 truncate text-[11px]" title={f.detail}>
                    {f.detail}
                  </p>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

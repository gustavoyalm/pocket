import { Link } from 'react-router-dom';
import { todayISO } from '@/lib/dates';
import { addDays, useForecast } from '@/lib/forecast';
import { cn, formatMoney } from '@/lib/utils';

const DAYS = 7;
const ROWS = 5;

const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' });

/** "hoje", "amanhã", "qua 05" */
function dayLabel(iso: string, today: string) {
  if (iso === today) return 'hoje';
  if (iso === addDays(today, 1)) return 'amanhã';
  const [y, m, d] = iso.split('-').map(Number);
  return `${weekday.format(new Date(y, m - 1, d)).replace('.', '')} ${String(d).padStart(2, '0')}`;
}

/** Contas a pagar pendentes que vencem nos próximos dias (atrasadas incluídas), para a tela inicial. */
export function UpcomingWidget() {
  // Mesmo horizonte do card "A pagar": reaproveita as mesmas consultas
  const { data, isLoading } = useForecast(6);
  const today = todayISO();
  const until = addDays(today, DAYS);
  const link = `/relatorios?r=a-pagar&inicio=${today}&fim=${until}`;

  if (isLoading || !data) return <div className="bg-muted/50 h-[214px] animate-pulse rounded-lg border" />;

  // Atrasadas já chegam com data de hoje
  const events = data.events.filter((e) => e.date <= until);
  const total = events.reduce((s, e) => s - e.amount, 0);
  const overdue = events.filter((e) => e.overdue);
  const overdueTotal = overdue.reduce((s, e) => s - e.amount, 0);
  const shown = events.slice(0, ROWS);
  const rest = events.length - shown.length;

  return (
    <section className="bg-card rounded-lg border p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-muted-foreground text-xs">Vencendo nos próximos {DAYS} dias</p>
          <p className="money mt-0.5 text-lg font-semibold">{formatMoney(total)}</p>
          <p className="text-muted-foreground h-4 text-[11px]">
            {overdue.length > 0 ? (
              <span className="text-destructive">
                {overdue.length} {overdue.length === 1 ? 'atrasada' : 'atrasadas'} ·{' '}
                <span className="money">{formatMoney(overdueTotal)}</span>
              </span>
            ) : (
              events.length > 0 && `${events.length} ${events.length === 1 ? 'conta' : 'contas'}`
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

      {events.length === 0 ? (
        <p className="text-muted-foreground py-10 text-center text-sm">Nada vencendo esta semana.</p>
      ) : (
        <Link to={link} className="group mt-3 block">
          <div className="flex h-[112px] flex-col justify-start gap-[5px]">
            {shown.map((e) => (
              <div key={e.key} className="flex h-[18px] items-center gap-2 text-[11px]">
                <span
                  className={cn(
                    'w-14 shrink-0',
                    e.overdue ? 'text-destructive font-medium' : e.date === today ? 'text-foreground font-medium' : 'text-muted-foreground',
                  )}
                  title={e.overdue ? `Venceu em ${e.originalDate.split('-').reverse().join('/')}` : undefined}
                >
                  {e.overdue ? 'atrasada' : dayLabel(e.date, today)}
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {e.description}
                  <span className="text-muted-foreground"> · {e.accountName}</span>
                </span>
                <span className="money shrink-0 text-right font-medium">{formatMoney(-e.amount)}</span>
              </div>
            ))}
          </div>
          <div className="text-muted-foreground mt-1.5 flex justify-between border-t pt-1.5 text-[11px]">
            <span>
              {events.length} {events.length === 1 ? 'conta pendente' : 'contas pendentes'}
            </span>
            {rest > 0 && <span className="group-hover:text-foreground">+ {rest} {rest === 1 ? 'outra' : 'outras'}</span>}
          </div>
        </Link>
      )}
    </section>
  );
}

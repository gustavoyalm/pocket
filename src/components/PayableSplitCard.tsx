import { useAccounts } from '@/lib/accounts';
import { useMonthCash } from '@/lib/monthCash';
import { formatMoney } from '@/lib/utils';

const OTHER = 'var(--muted-foreground)';

/**
 * Onde estão as contas a pagar do mês: quanto é fatura de cartão e quanto é o resto.
 * Barra segmentada (uma fatia por cartão, na cor dele, e uma para as outras contas), com as duas
 * porcentagens em destaque.
 */
export function PayableSplitCard({ month }: { month: string }) {
  const { data: cash, isLoading } = useMonthCash(month);
  const { data: accounts } = useAccounts();
  const colorOf = new Map(accounts?.map((a) => [a.id, a.color ?? '#71717a']));

  if (isLoading || !cash) return <div className="bg-muted/60 h-[120px] animate-pulse rounded-md" />;

  const total = cash.payable;
  const invoices = cash.items.filter((i) => i.kind === 'invoice' && i.total > 0);
  const cards = invoices.reduce((s, i) => s + i.total, 0);
  const others = total - cards;
  const pct = (v: number) => (total > 0 ? (v / total) * 100 : 0);
  const segments = [
    ...invoices.map((i) => ({
      key: i.key,
      label: i.label.replace(/^Fatura /, ''),
      value: i.total,
      color: colorOf.get(i.accountId ?? '') ?? '#71717a',
      other: false,
    })),
    ...(others > 0.004 ? [{ key: 'others', label: 'Outras contas', value: others, color: OTHER, other: true }] : []),
  ];

  return (
    <section>
      <h2 className="text-[15px] font-semibold">Onde está o que vence no mês</h2>
      {total <= 0 ? (
        <p className="text-muted-foreground py-6 text-center text-sm">Nenhuma conta a pagar no mês.</p>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <p className="money text-2xl leading-none font-semibold tracking-tight">
                {Math.round(pct(cards))}
                <span className="text-muted-foreground text-sm font-medium">%</span>
              </p>
              <p className="text-muted-foreground mt-1 text-[11px]">
                em cartões · <span className="money text-foreground">{formatMoney(cards)}</span>
              </p>
            </div>
            <div className="text-right">
              <p className="money text-2xl leading-none font-semibold tracking-tight">
                {Math.round(pct(others))}
                <span className="text-muted-foreground text-sm font-medium">%</span>
              </p>
              <p className="text-muted-foreground mt-1 text-[11px]">
                outras contas · <span className="money text-foreground">{formatMoney(others)}</span>
              </p>
            </div>
          </div>

          {/* Barra segmentada: fatias com um respiro entre elas, cantos arredondados */}
          <div className="mt-3 flex h-2 gap-1" role="img" aria-label={`${Math.round(pct(cards))}% em cartões`}>
            {segments.map((s) => (
              <div
                key={s.key}
                title={`${s.label}: ${formatMoney(s.value)} (${Math.round(pct(s.value))}%)`}
                className="h-full rounded-full transition-[flex-grow] duration-500"
                style={{
                  flexGrow: s.value,
                  minWidth: 6,
                  backgroundColor: s.color,
                  opacity: s.other ? 0.35 : 1,
                }}
              />
            ))}
          </div>

          <ul className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
            {segments.map((s) => (
              <li key={s.key} className="text-muted-foreground flex items-center gap-1.5">
                <span
                  className="size-2 rounded-full"
                  style={{ backgroundColor: s.color, opacity: s.other ? 0.35 : 1 }}
                />
                {s.label}
                <span className="money text-foreground font-medium">{Math.round(pct(s.value))}%</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

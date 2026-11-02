import { useState } from 'react';
import { useAccounts } from '@/lib/accounts';
import { currentMonth, isValidMonth } from '@/lib/dates';
import {
  useCreateCardFromPluggy,
  useLinkPluggyCard,
  usePluggyCards,
  useSyncPluggy,
  type PluggyCard,
} from '@/lib/imports';
import { formatMoney } from '@/lib/utils';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Select } from './ui/select';

/**
 * Cartões que o Pluggy devolveu em cada conexão. Cada um é vinculado a um cartão do pocket
 * (ou criado a partir dele); a importação usa esse vínculo antes do final do cartão.
 */
export function PluggyCards() {
  const { data: cards, isLoading } = usePluggyCards();

  if (isLoading) return <div className="bg-muted/50 h-16 animate-pulse rounded-md" />;
  if (!cards?.length) {
    return (
      <p className="text-muted-foreground rounded-md border border-dashed py-6 text-center text-xs">
        Os cartões aparecem aqui depois da primeira sincronização.
      </p>
    );
  }

  return (
    <div className="overflow-hidden rounded-md border">
      <table className="w-full text-sm">
        <thead className="border-b text-xs [&_th]:font-semibold">
          <tr>
            <th className="px-3 py-1.5 text-left">Cartão no banco</th>
            <th className="px-3 py-1.5 text-left">Finais</th>
            <th className="px-3 py-1.5 text-left">Fecha / vence</th>
            <th className="px-3 py-1.5 text-right">Limite</th>
            <th className="px-3 py-1.5 text-left">Cartão no pocket</th>
          </tr>
        </thead>
        <tbody>
          {cards.map((c) => (
            <CardRow key={c.id} card={c} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CardRow({ card }: { card: PluggyCard }) {
  const { data: accounts } = useAccounts();
  const link = useLinkPluggyCard();
  const create = useCreateCardFromPluggy();
  const sync = useSyncPluggy();
  const [importSince, setImportSince] = useState(currentMonth());
  const [error, setError] = useState<string | null>(null);

  const creditCards = accounts?.filter((a) => a.type === 'credit_card' && !a.archived) ?? [];
  const busy = link.isPending || create.isPending || sync.isPending;

  // Depois de vincular, busca de novo: o que foi descartado sem cartão (faturas antigas) volta a entrar
  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      await sync.mutateAsync();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar.');
    }
  }

  return (
    <tr className="border-t align-top">
      <td className="px-3 py-2">
        <div className="font-medium capitalize">{card.name || 'Cartão'}</div>
        {card.brand && <div className="text-muted-foreground text-[11px]">{card.brand}</div>}
      </td>
      <td className="px-3 py-2 text-xs tabular-nums">{card.finals.join(', ') || '—'}</td>
      <td className="px-3 py-2 text-xs tabular-nums">
        {card.closing_day ? `dia ${card.closing_day}` : '—'} / {card.due_day ? `dia ${card.due_day}` : '—'}
      </td>
      <td className="px-3 py-2 text-right text-xs tabular-nums">
        {card.credit_limit != null ? formatMoney(Number(card.credit_limit)) : '—'}
      </td>
      <td className="w-80 px-3 py-1.5">
        <Select
          aria-label="Cartão no pocket"
          value={card.account_id ?? ''}
          disabled={busy}
          onChange={(e) => {
            const accountId = e.target.value || null;
            void run(() => link.mutateAsync({ id: card.id, accountId }));
          }}
        >
          <option value="">Sem vínculo</option>
          {creditCards.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
        {!card.account_id && (
          <div className="mt-1.5 flex items-center gap-1.5">
            <Input
              type="month"
              aria-label="Importar a partir da fatura"
              title="Importar a partir da fatura"
              className="h-7 w-36 text-xs"
              value={importSince}
              onChange={(e) => setImportSince(e.target.value)}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy || !isValidMonth(importSince)}
              onClick={() => run(() => create.mutateAsync({ id: card.id, importSince }))}
            >
              Criar cartão
            </Button>
          </div>
        )}
        {sync.isPending && <p className="text-muted-foreground mt-1 text-[11px]">Buscando as transações…</p>}
        {error && <p className="text-destructive mt-1 text-[11px]">{error}</p>}
      </td>
    </tr>
  );
}

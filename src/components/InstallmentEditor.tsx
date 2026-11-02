import { Plus, X } from 'lucide-react';
import { formatInvoice } from '@/lib/cards';
import { shiftDate, shiftMonth } from '@/lib/dates';
import { cn, formatMoney, parseMoney } from '@/lib/utils';
import { Button } from './ui/button';
import { Input } from './ui/input';

export type InstallmentRow = {
  key: number;
  /** Data do pagamento (fora do cartão) */
  date: string;
  /** Fatura "YYYY-MM" (cartão) */
  invoice: string;
  amount: string;
  paid: boolean;
};

let nextKey = 1;
export const newRow = (r: Omit<InstallmentRow, 'key'>): InstallmentRow => ({ ...r, key: nextKey++ });

export const rowsTotal = (rows: InstallmentRow[]) =>
  Math.round(rows.reduce((s, r) => s + (parseMoney(r.amount) ?? 0), 0) * 100) / 100;

type Props = {
  rows: InstallmentRow[];
  onChange: (rows: InstallmentRow[]) => void;
  /** Cartão: cada parcela escolhe a fatura; fora dele, a data e se já está paga */
  card: boolean;
};

/** Lista editável de parcelas com data/fatura e valor livres (ex.: agora, daqui 3 e daqui 7 meses). */
export function InstallmentEditor({ rows, onChange, card }: Props) {
  const update = (key: number, patch: Partial<InstallmentRow>) =>
    onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  function add() {
    const last = rows[rows.length - 1];
    onChange([
      ...rows,
      newRow({
        date: last ? shiftDate(last.date, 1) : '',
        invoice: last ? shiftMonth(last.invoice, 1) : '',
        amount: last?.amount ?? '',
        paid: false,
      }),
    ]);
  }

  return (
    <div className="overflow-hidden rounded-md border">
      <table className="w-full text-sm">
        <thead className="border-b text-xs [&_th]:font-semibold">
          <tr>
            <th className="w-12 px-3 py-1.5 text-left font-medium">Nº</th>
            <th className="px-3 py-1.5 text-left font-medium">{card ? 'Fatura' : 'Data'}</th>
            <th className="w-40 px-3 py-1.5 text-right font-medium">Valor</th>
            {!card && <th className="w-20 px-3 py-1.5 text-center font-medium">Paga</th>}
            <th className="w-10" />
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const invalid = (parseMoney(r.amount) ?? 0) <= 0;
            return (
              <tr key={r.key} className="border-t">
                <td className="money text-muted-foreground px-3 py-1">
                  {i + 1}/{rows.length}
                </td>
                <td className="px-3 py-1">
                  {card ? (
                    <div className="flex items-center gap-2">
                      <Input
                        type="month"
                        aria-label={`Fatura da parcela ${i + 1}`}
                        className="h-8 w-44"
                        value={r.invoice}
                        onChange={(e) => update(r.key, { invoice: e.target.value })}
                      />
                      {r.invoice && <span className="text-muted-foreground text-xs">{formatInvoice(r.invoice)}</span>}
                    </div>
                  ) : (
                    <Input
                      type="date"
                      aria-label={`Data da parcela ${i + 1}`}
                      className="h-8 w-44"
                      value={r.date}
                      onChange={(e) => update(r.key, { date: e.target.value })}
                    />
                  )}
                </td>
                <td className="px-3 py-1">
                  <Input
                    inputMode="decimal"
                    placeholder="0,00"
                    aria-label={`Valor da parcela ${i + 1}`}
                    aria-invalid={invalid && r.amount !== ''}
                    className="money aria-invalid:border-destructive h-8 text-right"
                    value={r.amount}
                    onChange={(e) => update(r.key, { amount: e.target.value })}
                  />
                </td>
                {!card && (
                  <td className="px-3 py-1 text-center">
                    <input
                      type="checkbox"
                      aria-label={`Parcela ${i + 1} paga`}
                      checked={r.paid}
                      onChange={(e) => update(r.key, { paid: e.target.checked })}
                      className="accent-success size-4 align-middle"
                    />
                  </td>
                )}
                <td className="pr-2 text-right">
                  <button
                    type="button"
                    aria-label={`Remover parcela ${i + 1}`}
                    disabled={rows.length <= 2}
                    onClick={() => onChange(rows.filter((x) => x.key !== r.key))}
                    className="text-muted-foreground hover:text-destructive rounded p-1 disabled:opacity-30"
                  >
                    <X className="size-3.5" />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot className="bg-muted/40">
          <tr className="border-t">
            <td colSpan={2} className="px-2 py-1">
              <Button type="button" size="sm" variant="ghost" onClick={add} disabled={rows.length >= 72}>
                <Plus /> Adicionar parcela
              </Button>
            </td>
            <td className={cn('money px-3 py-1.5 text-right text-sm font-semibold')}>{formatMoney(rowsTotal(rows))}</td>
            <td colSpan={card ? 1 : 2} />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

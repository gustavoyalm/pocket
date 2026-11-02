import { useMemo, useState, type ReactNode } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { useAccounts } from '@/lib/accounts';
import { formatInvoice } from '@/lib/cards';
import { useCategoryLookup } from '@/lib/categories';
import { brazilMoment, formatShortDate, todayISO } from '@/lib/dates';
import { useTagLookup } from '@/lib/tags';
import { TagChip } from '@/components/TagChip';
import { useToggleTransactionPaid, type Transaction } from '@/lib/transactions';
import { useToggleTransferPaid, type Transfer } from '@/lib/transfers';
import { cn, formatMoney } from '@/lib/utils';
import { ConfirmPopover } from './ConfirmPopover';
import { PaidToggle } from './PaidToggle';
import { Table, Td, Th, THead, Tr } from './ui/table';

type Props = {
  transactions: Transaction[];
  onSelect: (t: Transaction) => void;
  /** Transferências exibidas junto, ordenadas pela data */
  transfers?: Transfer[];
  onSelectTransfer?: (t: Transfer) => void;
  /** Clique numa tag (recebe o id; ex.: para filtrar). Sem isso, as tags só são exibidas. */
  onTagClick?: (tagId: string) => void;
  /** Linha extra no topo (ex.: digitação rápida de uma nova transação) */
  newRow?: ReactNode;
  /** Versão para espaços estreitos (ex.: Visão geral): sem coluna Conta e colunas menores */
  compact?: boolean;
};

type Row =
  | { kind: 'transaction'; date: string; created: string; item: Transaction }
  | { kind: 'transfer'; date: string; created: string; item: Transfer };

const verbs = {
  expense: ['pago', 'pendente'],
  income: ['recebido', 'a receber'],
  transfer: ['efetivada', 'pendente'],
} as const;

/** Título e botão da confirmação, conforme o tipo e o sentido da troca. */
function confirmText(row: Row) {
  const kind = row.kind === 'transfer' ? 'transfer' : row.item.type;
  const [done, pending] = verbs[kind];
  const target = row.item.paid ? pending : done;
  return { title: `Marcar como ${target}?`, confirmLabel: `Marcar como ${target}` };
}

export function TransactionTable({
  transactions,
  onSelect,
  transfers = [],
  onSelectTransfer,
  onTagClick,
  newRow,
  compact = false,
}: Props) {
  // Larguras das colunas fixas (a Descrição fica com o resto)
  const col = compact
    ? { category: 'w-48 min-w-48', value: 'w-32 min-w-32' }
    : {
        category: 'w-56 min-w-56 xl:w-64 xl:min-w-64',
        value: 'w-44 min-w-44 xl:w-48 xl:min-w-48',
      };
  // max-w-0: o conteúdo trunca na largura da coluna (que pode ser redimensionada) em vez de alargá-la
  const accountCell = cn('text-muted-foreground hidden max-w-0', !compact && 'md:table-cell');
  const { data: accounts } = useAccounts();
  const categories = useCategoryLookup();
  const tags = useTagLookup();
  const toggleTransaction = useToggleTransactionPaid();
  const toggleTransfer = useToggleTransferPaid();
  const today = todayISO();

  // Confirmação antes de trocar pago/pendente (evita clique acidental)
  const [confirm, setConfirm] = useState<{ row: Row; anchor: DOMRect } | null>(null);
  const describe = (row: Row) => {
    const name =
      row.kind === 'transfer'
        ? row.item.description || 'Transferência'
        : row.item.description || categories.get(row.item.category_id)?.name || 'Sem descrição';
    const { date } = formatShortDate(row.date);
    return (
      <>
        {name} · <span className="money">{formatMoney(row.item.amount)}</span> · {date}
      </>
    );
  };
  const confirmChange = () => {
    if (!confirm) return;
    const { row } = confirm;
    const paid = !row.item.paid;
    if (row.kind === 'transfer') toggleTransfer.mutate({ id: row.item.id, paid });
    else toggleTransaction.mutate({ id: row.item.id, paid });
    setConfirm(null);
  };
  const accountsById = useMemo(() => new Map(accounts?.map((a) => [a.id, a])), [accounts]);

  const rows = useMemo<Row[]>(
    () =>
      [
        ...transactions.map((item) => ({ kind: 'transaction' as const, date: item.date, created: item.created_at, item })),
        ...transfers.map((item) => ({ kind: 'transfer' as const, date: item.date, created: item.created_at, item })),
      ].sort((a, b) => b.date.localeCompare(a.date) || b.created.localeCompare(a.created)),
    [transactions, transfers],
  );

  return (
    <>
      <Table resizeId={compact ? 'transactions-compact' : 'transactions'}>
        <THead>
          <tr>
            {/* min-w: a Descrição é flexível e, sem mínimo, espremeria as demais colunas */}
            <Th className="w-9 min-w-9 pr-0">
              <span className="sr-only">Situação</span>
            </Th>
            <Th col="date" minWidth={72} className="w-32 min-w-32">
              Data
            </Th>
            <Th flex>Descrição</Th>
            <Th col="category" minWidth={80} className={cn('hidden md:table-cell', col.category)}>
              Categoria
            </Th>
            <Th col="account" minWidth={80} className={cn('hidden w-48 min-w-48 xl:w-56 xl:min-w-56', !compact && 'md:table-cell')}>
              Conta
            </Th>
            <Th col="value" minWidth={80} className={cn('text-right', col.value)}>
              Valor
            </Th>
          </tr>
        </THead>
        <tbody>
          {newRow}
          {rows.map((row) => {
            const { date, weekday } = formatShortDate(row.date);
            const paid = row.item.paid;
            const overdue = !paid && row.date < today;
            // Horário da compra (vindo do banco): ao lado da data quando é o mesmo dia; nas parcelas, na dica
            const bought = row.kind === 'transaction' && row.item.purchased_at ? brazilMoment(row.item.purchased_at) : null;
            const sameDay = bought?.date === row.date;
            const dateCell = (
              <Td
                className={cn('money text-xs whitespace-nowrap', overdue && 'text-destructive')}
                title={bought && !sameDay ? `Compra em ${formatShortDate(bought.date).date} às ${bought.time}` : undefined}
              >
                {date} <span className={overdue ? 'text-destructive/70' : 'text-muted-foreground'}>{weekday}</span>
                {bought && sameDay && <span className="text-muted-foreground"> {bought.time}</span>}
              </Td>
            );

            if (row.kind === 'transfer') {
              const t = row.item;
              const from = accountsById.get(t.from_account_id);
              const to = accountsById.get(t.to_account_id);
              return (
                <Tr key={`tr-${t.id}`} onClick={onSelectTransfer && (() => onSelectTransfer(t))}>
                  <Td className="pr-0">
                    <PaidToggle
                      paid={t.paid}
                      overdue={overdue}
                      kind="transfer"
                      onToggle={(anchor) => setConfirm({ row, anchor })}
                    />
                  </Td>
                  {dateCell}
                  <Td className="w-full max-w-0">
                    <span className="block truncate">
                      {t.description || (to?.type === 'credit_card' ? 'Pagamento de fatura' : 'Transferência')}
                      {t.invoice_month && (
                        <span className="text-muted-foreground ml-2 text-xs">
                          fatura {formatInvoice(t.invoice_month.slice(0, 7))}
                        </span>
                      )}
                    </span>
                  </Td>
                  <Td className="text-muted-foreground hidden max-w-0 md:table-cell">
                    <span className="flex items-center gap-2 overflow-hidden">
                      <ArrowLeftRight className="size-3 shrink-0" />
                      Transferência
                    </span>
                  </Td>
                  <Td className={accountCell}>
                    <span className="block truncate">
                      {from?.name} → {to?.name}
                    </span>
                  </Td>
                  <Td className={cn('money text-muted-foreground text-right font-medium', !paid && 'opacity-60')}>
                    {formatMoney(t.amount)}
                  </Td>
                </Tr>
              );
            }

            const t = row.item;
            const sub = categories.get(t.category_id);
            const parent = categories.parentOf(sub);
            const account = accountsById.get(t.account_id);
            return (
              <Tr key={t.id} onClick={() => onSelect(t)}>
                <Td className="pr-0">
                  <PaidToggle
                    paid={t.paid}
                    overdue={overdue}
                    kind={t.type}
                    onToggle={(anchor) => setConfirm({ row, anchor })}
                  />
                </Td>
                {dateCell}
                <Td className="w-full max-w-0">
                  <div className="flex items-center gap-2 overflow-hidden">
                    <span className="truncate">
                      {t.description || <span className="text-muted-foreground">{sub?.name ?? 'Sem descrição'}</span>}
                      {t.notes && <span className="text-muted-foreground ml-2 text-xs">{t.notes}</span>}
                    </span>
                    {t.installment_total && (
                      <span className="money text-muted-foreground shrink-0 rounded border px-1 text-[11px] leading-4">
                        {t.installment_number}/{t.installment_total}
                      </span>
                    )}
                    {t.tagIds.map((tagId) => {
                      const tag = tags.get(tagId);
                      if (!tag) return null;
                      return (
                        <TagChip
                          key={tagId}
                          tag={tag}
                          interactive={!!onTagClick}
                          role={onTagClick ? 'button' : undefined}
                          title={onTagClick ? `Filtrar por "${tag.name}"` : undefined}
                          onClick={(e) => {
                            if (!onTagClick) return;
                            e.stopPropagation();
                            onTagClick(tagId);
                          }}
                        />
                      );
                    })}
                  </div>
                </Td>
                <Td className="hidden max-w-0 md:table-cell">
                  <span className="flex items-center gap-2">
                    <span
                      className="size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: categories.colorOf(sub) }}
                    />
                    <span className="truncate">
                      {parent && <span className="text-muted-foreground">{parent.name} › </span>}
                      {sub?.name}
                    </span>
                  </span>
                </Td>
                <Td className={accountCell}>
                  <span className="block truncate">
                    {account?.name}
                    {t.invoice_month && (
                      <span className="text-muted-foreground/70 text-xs" title="Fatura">
                        {' '}
                        · {formatInvoice(t.invoice_month.slice(0, 7))}
                      </span>
                    )}
                  </span>
                </Td>
                <Td
                  className={cn(
                    'money text-right font-medium',
                    t.type === 'income' ? 'text-success' : 'text-destructive',
                    !paid && 'opacity-60',
                  )}
                >
                  {t.type === 'income' ? '+' : '−'}
                  {formatMoney(t.amount)}
                </Td>
              </Tr>
            );
          })}
        </tbody>
      </Table>
      {confirm && (
        <ConfirmPopover
          anchor={confirm.anchor}
          {...confirmText(confirm.row)}
          tone={confirm.row.item.paid ? 'default' : 'success'}
          onConfirm={confirmChange}
          onCancel={() => setConfirm(null)}
        >
          {describe(confirm.row)}
        </ConfirmPopover>
      )}
    </>
  );
}

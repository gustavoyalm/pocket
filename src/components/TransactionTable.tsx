import { useMemo, useState, type ReactNode } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { useAccounts } from '@/lib/accounts';
import { formatInvoice } from '@/lib/cards';
import { useCategoryLookup } from '@/lib/categories';
import { brazilMoment, formatShortDate, todayISO } from '@/lib/dates';
import { useTagLookup } from '@/lib/tags';
import { useIsMobile } from '@/lib/useMediaQuery';
import { TagChip } from '@/components/TagChip';
import { useToggleTransactionPaid, type Transaction } from '@/lib/transactions';
import { useToggleTransferPaid, type Transfer } from '@/lib/transfers';
import { cn, formatMoney } from '@/lib/utils';
import { CategoryMark } from './CategoryMark';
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
  /** Clique no título da coluna ordena por ela (a escolha fica salva no navegador) */
  sortable?: boolean;
};

type SortKey = 'status' | 'date' | 'description' | 'category' | 'account' | 'value';
type Sort = { key: SortKey; dir: 'asc' | 'desc' };
const DEFAULT_SORT: Sort = { key: 'date', dir: 'desc' };
// Primeiro clique: datas e valores do maior para o menor; textos de A a Z; pendentes primeiro
const firstDir: Record<SortKey, Sort['dir']> = {
  status: 'asc',
  date: 'desc',
  description: 'asc',
  category: 'asc',
  account: 'asc',
  value: 'desc',
};
const SORT_KEY = 'pocket:transactions-sort';

function readSort(): Sort {
  try {
    const s = JSON.parse(localStorage.getItem(SORT_KEY) ?? 'null');
    if (s && s.key in firstDir && (s.dir === 'asc' || s.dir === 'desc')) return s;
  } catch {
    // sem storage: ordem padrão
  }
  return DEFAULT_SORT;
}

const collator = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });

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
  sortable = false,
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
  const isMobile = useIsMobile();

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

  const [sortState, setSortState] = useState<Sort>(() => (sortable ? readSort() : DEFAULT_SORT));
  const sort = sortable ? sortState : DEFAULT_SORT;
  // Clique: numa coluna nova ordena no sentido inicial dela; de novo inverte; de novo volta à ordem padrão (data)
  const toggleSort = (key: SortKey) => {
    const next: Sort =
      sort.key !== key
        ? { key, dir: firstDir[key] }
        : sort.dir === firstDir[key]
          ? { key, dir: sort.dir === 'asc' ? 'desc' : 'asc' }
          : DEFAULT_SORT;
    setSortState(next);
    try {
      if (next.key === DEFAULT_SORT.key && next.dir === DEFAULT_SORT.dir) localStorage.removeItem(SORT_KEY);
      else localStorage.setItem(SORT_KEY, JSON.stringify(next));
    } catch {
      // ignora
    }
  };
  const sortProps = (key: SortKey) =>
    sortable ? { sorted: sort.key === key ? sort.dir : null, onSort: () => toggleSort(key) } : {};

  const rows = useMemo<Row[]>(() => {
    const all: Row[] = [
      ...transactions.map((item) => ({ kind: 'transaction' as const, date: item.date, created: item.created_at, item })),
      ...transfers.map((item) => ({ kind: 'transfer' as const, date: item.date, created: item.created_at, item })),
    ];
    // Valor de cada linha na coluna escolhida
    const value = (r: Row): string | number => {
      switch (sort.key) {
        case 'status':
          return r.item.paid ? 1 : 0;
        case 'date':
          return r.date;
        case 'value':
          return r.item.amount;
        case 'description':
          if (r.kind === 'transfer') return r.item.description || 'Transferência';
          return r.item.description || categories.get(r.item.category_id)?.name || '';
        case 'category': {
          if (r.kind === 'transfer') return 'Transferência';
          const sub = categories.get(r.item.category_id);
          const parent = categories.parentOf(sub);
          return `${parent ? `${parent.name} › ` : ''}${sub?.name ?? ''}`;
        }
        case 'account':
          return accountsById.get(r.kind === 'transfer' ? r.item.from_account_id : r.item.account_id)?.name ?? '';
      }
    };
    const sign = sort.dir === 'asc' ? 1 : -1;
    const byDate = (a: Row, b: Row) => b.date.localeCompare(a.date) || b.created.localeCompare(a.created);
    return all.sort((a, b) => {
      const va = value(a);
      const vb = value(b);
      const c = typeof va === 'number' && typeof vb === 'number' ? va - vb : collator.compare(String(va), String(vb));
      // Empate: mais recente primeiro
      return sign * c || byDate(a, b);
    });
  }, [transactions, transfers, sort.key, sort.dir, categories, accountsById]);

  const confirmPopover = confirm && (
    <ConfirmPopover
      anchor={confirm.anchor}
      {...confirmText(confirm.row)}
      tone={confirm.row.item.paid ? 'default' : 'success'}
      onConfirm={confirmChange}
      onCancel={() => setConfirm(null)}
    >
      {describe(confirm.row)}
    </ConfirmPopover>
  );

  // Celular: lista agrupada por dia (na ordem por data) em vez da tabela de colunas
  if (isMobile) {
    const byDay = sort.key === 'date';
    const groups: { key: string; rows: Row[] }[] = [];
    for (const row of rows) {
      const key = byDay ? row.date : 'all';
      const last = groups[groups.length - 1];
      if (last?.key === key) last.rows.push(row);
      else groups.push({ key, rows: [row] });
    }
    return (
      <>
        <div className="space-y-3">
          {groups.map((g) => {
            const net = g.rows.reduce(
              (s, r) => (r.kind === 'transfer' ? s : s + (r.item.type === 'income' ? r.item.amount : -r.item.amount)),
              0,
            );
            const { date, weekday } = formatShortDate(g.key === 'all' ? today : g.key);
            return (
              <section key={g.key}>
                {byDay && (
                  <div className="flex items-baseline justify-between px-1 pb-1.5">
                    <p className="eyebrow">
                      {g.key === today ? 'Hoje' : weekday} · <span className="money">{date}</span>
                    </p>
                    <p className={cn('money text-xs', net < 0 ? 'text-muted-foreground' : 'text-success')}>
                      {net > 0 ? '+' : net < 0 ? '−' : ''}
                      {formatMoney(Math.abs(net))}
                    </p>
                  </div>
                )}
                <ul className="bg-card divide-y overflow-hidden rounded-xl border">
                  {g.rows.map((row) => (
                    <MobileRow
                      key={`${row.kind}-${row.item.id}`}
                      row={row}
                      today={today}
                      showDate={!byDay}
                      categories={categories}
                      accountsById={accountsById}
                      onOpen={() =>
                        row.kind === 'transfer' ? onSelectTransfer?.(row.item) : onSelect(row.item)
                      }
                      onToggle={(anchor) => setConfirm({ row, anchor })}
                    />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
        {confirmPopover}
      </>
    );
  }

  return (
    <>
      <Table resizeId={compact ? 'transactions-compact' : 'transactions'}>
        <THead>
          <tr>
            {/* min-w: a Descrição é flexível e, sem mínimo, espremeria as demais colunas */}
            <Th
              className="w-9 min-w-9 pr-0"
              title={sortable ? 'Ordenar por situação (pendentes primeiro)' : undefined}
              {...sortProps('status')}
            >
              <span className="sr-only">Situação</span>
            </Th>
            <Th col="date" minWidth={72} className="w-32 min-w-32" {...sortProps('date')}>
              Data
            </Th>
            <Th flex {...sortProps('description')}>
              Descrição
            </Th>
            <Th col="category" minWidth={80} className={cn('hidden md:table-cell', col.category)} {...sortProps('category')}>
              Categoria
            </Th>
            <Th
              col="account"
              minWidth={80}
              className={cn('hidden w-48 min-w-48 xl:w-56 xl:min-w-56', !compact && 'md:table-cell')}
              {...sortProps('account')}
            >
              Conta
            </Th>
            <Th col="value" minWidth={80} className={cn('text-right', col.value)} {...sortProps('value')}>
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
                    <CategoryMark icon={categories.iconOf(sub)} color={categories.colorOf(sub)} />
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
      {confirmPopover}
    </>
  );
}

/** Linha da lista do celular: marca da categoria, descrição, categoria · conta embaixo, valor à direita. */
function MobileRow({
  row,
  today,
  showDate,
  categories,
  accountsById,
  onOpen,
  onToggle,
}: {
  row: Row;
  today: string;
  showDate: boolean;
  categories: ReturnType<typeof useCategoryLookup>;
  accountsById: Map<string, { name: string; type: string }>;
  onOpen: () => void;
  onToggle: (anchor: DOMRect) => void;
}) {
  const paid = row.item.paid;
  const overdue = !paid && row.date < today;
  let mark: ReactNode;
  let title: ReactNode;
  let subtitle: string;
  let amount: ReactNode;

  if (row.kind === 'transfer') {
    const t = row.item;
    const from = accountsById.get(t.from_account_id);
    const to = accountsById.get(t.to_account_id);
    mark = <ArrowLeftRight className="text-muted-foreground size-4" />;
    title = t.description || (to?.type === 'credit_card' ? 'Pagamento de fatura' : 'Transferência');
    subtitle = `${from?.name ?? ''} → ${to?.name ?? ''}`;
    amount = <span className="text-muted-foreground">{formatMoney(t.amount)}</span>;
  } else {
    const t = row.item;
    const sub = categories.get(t.category_id);
    mark = <CategoryMark icon={categories.iconOf(sub)} color={categories.colorOf(sub)} size="md" />;
    title = t.description || sub?.name || 'Sem descrição';
    subtitle = [
      t.description ? sub?.name : null,
      accountsById.get(t.account_id)?.name,
      t.installment_total ? `${t.installment_number}/${t.installment_total}` : null,
    ]
      .filter(Boolean)
      .join(' · ');
    amount = (
      <span className={t.type === 'income' ? 'text-success' : 'text-foreground'}>
        {t.type === 'income' ? '+' : '−'}
        {formatMoney(t.amount)}
      </span>
    );
  }

  return (
    <li className="active:bg-muted/60 flex min-h-14 items-center gap-3 px-3 py-2 transition-colors" onClick={onOpen}>
      <span className="bg-muted flex size-9 shrink-0 items-center justify-center rounded-full">{mark}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{title}</p>
        <p className="text-muted-foreground truncate text-xs">
          {showDate && <span className="money">{formatShortDate(row.date).date} · </span>}
          {subtitle}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-0.5">
        <span className={cn('money text-sm font-semibold', !paid && 'opacity-60')}>{amount}</span>
        {!paid && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggle(e.currentTarget.getBoundingClientRect());
            }}
            className={cn(
              'rounded-full border px-1.5 text-[10px] leading-4 font-medium',
              overdue ? 'border-destructive/40 text-destructive' : 'text-muted-foreground',
            )}
          >
            {overdue ? 'atrasada' : 'pendente'}
          </button>
        )}
      </div>
    </li>
  );
}

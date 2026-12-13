import { QueryIssue } from '@/components/QueryIssue';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeftRight, ChevronLeft, ChevronRight, ListFilter, Plus, Search } from 'lucide-react';
import { useAccounts } from '@/lib/accounts';
import { groupCategories, useCategories } from '@/lib/categories';
import { currentMonth, formatMonth, isValidMonth, shiftMonth, todayISO } from '@/lib/dates';
import { useTagLookup, useTags } from '@/lib/tags';
import { summarize, useTransactions, type TransactionType } from '@/lib/transactions';
import { useTransfers } from '@/lib/transfers';
import { cn, formatMoney } from '@/lib/utils';
import { useTransactionDialog } from '@/components/TransactionDialog';
import { TransactionInlineRow } from '@/components/TransactionInlineRow';
import { TransactionTable } from '@/components/TransactionTable';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { PageHeader } from '@/components/PageHeader';
import { useIsMobile } from '@/lib/useMediaQuery';
import { TransactionsMobile } from './mobile/TransactionsMobile';

type TypeFilter = 'all' | TransactionType;
type StatusFilter = 'all' | 'paid' | 'pending' | 'overdue';

const typeFilters: { value: TypeFilter; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: 'expense', label: 'Despesas' },
  { value: 'income', label: 'Receitas' },
];

export function Transactions() {
  const [params, setParams] = useSearchParams();
  const month = isValidMonth(params.get('mes')) ? params.get('mes')! : currentMonth();
  const setMonth = (m: string) =>
    setParams(m === currentMonth() ? {} : { mes: m }, { replace: true });
  if (useIsMobile()) return <TransactionsMobile month={month} setMonth={setMonth} />;
  return <TransactionsDesktop month={month} setMonth={setMonth} />;
}

function TransactionsDesktop({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {

  const tx = useTransactions(month);
  const { data: transactions } = tx;
  const { data: accounts } = useAccounts();
  const { data: categories } = useCategories();
  const { openTransaction, openTransfer, setNewTransactionHandler } = useTransactionDialog();
  const tr = useTransfers(month);
  const { data: transfers } = tr;
  const isLoading = tx.isLoading || tr.isLoading;
  const error = tx.error || tr.error;

  // Teste: no desktop, nova transação é digitada direto numa linha da tabela (o "N" também abre)
  const [adding, setAdding] = useState(false);
  const startNew = useCallback(() => {
    if (matchMedia('(min-width: 768px)').matches) setAdding(true);
    else openTransaction();
  }, [openTransaction]);
  useEffect(() => {
    setNewTransactionHandler(startNew);
    return () => setNewTransactionHandler(null);
  }, [setNewTransactionHandler, startNew]);

  const [params] = useSearchParams();
  const [typeFilter, setTypeFilter] = useState<TypeFilter>(params.get('tipo') === 'income' ? 'income' : 'all');
  const [accountFilter, setAccountFilter] = useState(params.get('conta') ?? '');
  // Filtro de categoria: id de uma categoria-pai (pega todas as subs) ou de uma subcategoria
  const [categoryFilter, setCategoryFilter] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const { data: tags } = useTags();
  const tagLookup = useTagLookup();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [showFilters, setShowFilters] = useState(false);
  const activeSelects = [accountFilter, categoryFilter, tagFilter, statusFilter !== 'all'].filter(Boolean).length;
  const today = todayISO();
  const matchesStatus = (item: { paid: boolean; date: string }) =>
    statusFilter === 'all' ||
    (statusFilter === 'paid' && item.paid) ||
    (statusFilter === 'pending' && !item.paid) ||
    (statusFilter === 'overdue' && !item.paid && item.date < today);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const byId = new Map(categories?.map((c) => [c.id, c]));
    // Texto pesquisável da categoria: "pai sub"
    const categoryText = (id: string) => {
      const sub = byId.get(id);
      const parent = sub?.parent_id ? byId.get(sub.parent_id) : undefined;
      return `${parent?.name ?? ''} ${sub?.name ?? ''}`.toLowerCase();
    };
    return (transactions ?? []).filter(
      (t) =>
        (typeFilter === 'all' || t.type === typeFilter) &&
        (!accountFilter || t.account_id === accountFilter) &&
        (!categoryFilter ||
          t.category_id === categoryFilter ||
          byId.get(t.category_id)?.parent_id === categoryFilter) &&
        (!tagFilter || t.tagIds.includes(tagFilter)) &&
        matchesStatus(t) &&
        (!q ||
          t.description?.toLowerCase().includes(q) ||
          t.tagIds.some((id) => tagLookup.get(id)?.name.toLowerCase().includes(q)) ||
          t.notes?.toLowerCase().includes(q) ||
          categoryText(t.category_id).includes(q)),
    );
  }, [transactions, categories, tagLookup, typeFilter, accountFilter, categoryFilter, tagFilter, statusFilter, today, search]);

  // Transferências só aparecem sem filtros de tipo/categoria/tag (não têm essas informações)
  const filteredTransfers = useMemo(() => {
    if (typeFilter !== 'all' || categoryFilter || tagFilter) return [];
    const q = search.trim().toLowerCase();
    return (transfers ?? []).filter(
      (t) =>
        (!accountFilter || t.from_account_id === accountFilter || t.to_account_id === accountFilter) &&
        matchesStatus(t) &&
        (!q || t.description?.toLowerCase().includes(q)),
    );
  }, [transfers, typeFilter, categoryFilter, tagFilter, accountFilter, statusFilter, today, search]);

  const totals = summarize(filtered);
  const rowCount = filtered.length + filteredTransfers.length;
  const hasFilters =
    typeFilter !== 'all' || statusFilter !== 'all' || accountFilter || categoryFilter || tagFilter || search;
  const categoryGroups = groupCategories(categories).filter(
    (g) => typeFilter === 'all' || g.type === typeFilter,
  );

  return (
    <div className="space-y-3">
      <PageHeader
        title="Transações"
        actions={
          <>
            <Totals totals={totals} className="mr-3 hidden lg:flex" />
            <Button size="sm" variant="outline" className="max-md:hidden" onClick={() => openTransfer()}>
              <ArrowLeftRight />
              Transferência
            </Button>
            <Button size="sm" className="max-md:hidden" onClick={startNew}>
              <Plus />
              Nova transação
            </Button>
          </>
        }
      >
        <div className="flex items-center">
          <Button variant="ghost" size="icon" className="size-7" aria-label="Mês anterior" onClick={() => setMonth(shiftMonth(month, -1))}>
            <ChevronLeft />
          </Button>
          <span className="w-36 text-center text-sm font-medium">{formatMonth(month)}</span>
          <Button variant="ghost" size="icon" className="size-7" aria-label="Próximo mês" onClick={() => setMonth(shiftMonth(month, 1))}>
            <ChevronRight />
          </Button>
          {month !== currentMonth() && (
            <button
              type="button"
              onClick={() => setMonth(currentMonth())}
              className="text-muted-foreground hover:text-foreground ml-1 text-xs underline-offset-4 hover:underline"
            >
              hoje
            </button>
          )}
        </div>
      </PageHeader>

      <div>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="flex items-center gap-2">
          <div className="inline-flex shrink-0 gap-0.5">
            {typeFilters.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={typeFilter === value}
                onClick={() => setTypeFilter(value)}
                className={cn(
                  'text-muted-foreground flex-1 rounded-sm px-2.5 py-1 text-xs font-medium transition-colors',
                  typeFilter === value && 'bg-primary/10 text-primary',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {/* Celular: os filtros de lista ficam recolhidos atrás deste botão */}
          <Button
            variant="outline"
            size="sm"
            className={cn('ml-auto sm:hidden', (showFilters || activeSelects > 0) && 'text-primary')}
            aria-expanded={showFilters}
            onClick={() => setShowFilters((v) => !v)}
          >
            <ListFilter />
            Filtros{activeSelects > 0 && ` (${activeSelects})`}
          </Button>
          </div>
          <div className={cn('sm:w-44', !showFilters && 'max-sm:hidden')}>
            <Select
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              aria-label="Conta"
              className="h-8 text-xs"
            >
              <option value="">Todas as contas</option>
              {accounts?.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </div>
          <div className={cn('sm:w-52', !showFilters && 'max-sm:hidden')}>
            <Select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Categoria"
              className="h-8 text-xs"
            >
              <option value="">Todas as categorias</option>
              {categoryGroups.map((g) => (
                <optgroup key={g.id} label={`${g.name}${typeFilter === 'all' ? (g.type === 'income' ? ' (receita)' : '') : ''}`}>
                  <option value={g.id}>{g.name} — todas</option>
                  {g.children.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </div>
          {(tags?.length ?? 0) > 0 && (
            <div className={cn('sm:w-40', !showFilters && 'max-sm:hidden')}>
              <Select
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value)}
                aria-label="Tag"
                className="h-8 text-xs"
              >
                <option value="">Todas as tags</option>
                {tags?.map((tag) => (
                  <option key={tag.id} value={tag.id}>
                    {tag.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
          <div className={cn('sm:w-36', !showFilters && 'max-sm:hidden')}>
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              aria-label="Situação"
              className="h-8 text-xs"
            >
              <option value="all">Todas as situações</option>
              <option value="paid">Pagas</option>
              <option value="pending">Pendentes</option>
              <option value="overdue">Atrasadas</option>
            </Select>
          </div>
          <div className="relative sm:w-56">
            <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
            <Input
              placeholder="Buscar"
              aria-label="Buscar"
              className="h-8 pl-8 text-xs"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      <Totals totals={totals} className="flex lg:hidden" />

      {error && <QueryIssue retry={() => { void tx.refetch(); void tr.refetch(); }}>Lista incompleta. Falha ao atualizar o mês.</QueryIssue>}

      {isLoading ? (
        <div className="bg-muted/50 h-64 animate-pulse rounded-lg border" />
      ) : error && !rowCount && !adding ? null : rowCount === 0 && !adding ? (
        <div className="text-muted-foreground flex flex-col items-center gap-3 rounded-lg border border-dashed py-16 text-sm">
          {hasFilters ? (
            'Nenhuma transação encontrada com esses filtros.'
          ) : (
            <>
              Nenhuma transação em {formatMonth(month)}.
              <Button variant="outline" size="sm" onClick={startNew}>
                <Plus />
                Lançar transação
              </Button>
            </>
          )}
        </div>
      ) : (
        <>
          <TransactionTable
            transactions={filtered}
            onSelect={openTransaction}
            transfers={filteredTransfers}
            onSelectTransfer={(t) => openTransfer(t)}
            onTagClick={setTagFilter}
            sortable
            newRow={adding && <TransactionInlineRow month={month} onClose={() => setAdding(false)} />}
          />
          <p className="text-muted-foreground text-xs">
            {filtered.length} {filtered.length === 1 ? 'transação' : 'transações'}
            {filteredTransfers.length > 0 &&
              ` · ${filteredTransfers.length} ${filteredTransfers.length === 1 ? 'transferência' : 'transferências'}`}
          </p>
        </>
      )}
    </div>
  );
}

function Totals({ totals, className }: { totals: ReturnType<typeof summarize>; className?: string }) {
  return (
    <dl className={cn('flex-wrap gap-x-5 gap-y-1 text-xs', className)}>
      <Stat label="Receitas" value={totals.income} className="text-success" />
      <Stat label="Despesas" value={totals.expense} className="text-destructive" />
      <Stat
        label="Resultado"
        value={totals.net}
        className={totals.net < 0 ? 'text-destructive' : totals.net > 0 ? 'text-success' : ''}
      />
      {totals.pendingExpense > 0 && (
        <Stat label="A pagar" value={totals.pendingExpense} className="text-destructive opacity-70" />
      )}
      {totals.pendingIncome > 0 && (
        <Stat label="A receber" value={totals.pendingIncome} className="text-success opacity-70" />
      )}
    </dl>
  );
}

function Stat({ label, value, className }: { label: string; value: number; className?: string }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn('money font-medium', className)}>{formatMoney(value)}</dd>
    </div>
  );
}

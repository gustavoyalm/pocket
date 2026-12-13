import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronRight, X } from 'lucide-react';
import { useAccounts } from '@/lib/accounts';
import { invoiceFor, isCard } from '@/lib/cards';
import { useCategories, useCategoryLookup, useCategoryUsage } from '@/lib/categories';
import { categoryIcons } from '@/lib/categoryIcons';
import { shiftMonth, todayISO } from '@/lib/dates';
import { addDays } from '@/lib/forecast';
import { normalizeTag, useTagLookup } from '@/lib/tags';
import { useProjects } from '@/lib/projects';
import {
  useCreateInstallments,
  useDeleteTransaction,
  useSaveTransaction,
  type Transaction,
  type TransactionType,
} from '@/lib/transactions';
import type { Transfer } from '@/lib/transfers';
import { cn } from '@/lib/utils';
import { TransferForm, type TransferDefaults } from '../TransferForm';
import { Dot, MChip, MSegmented, MSwitch, fmt, invoiceLabel } from './m';

type Kind = TransactionType | 'transfer';

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Centavos digitados → valor ("48990" → 489,90), como nas maquininhas */
const fromCents = (digits: string) => Number(digits || '0') / 100;

/**
 * Nova transação (e edição) no celular: tela cheia, valor grande no topo, escolhas por toque
 * (categorias mais usadas, contas, Hoje/Ontem) e parcelas com − / +.
 */
export function TransactionSheet({
  transaction,
  transfer,
  transferDefaults,
  startAs,
  onClose,
}: {
  transaction?: Transaction;
  transfer?: Transfer;
  transferDefaults?: TransferDefaults;
  startAs?: Kind;
  onClose: () => void;
}) {
  const editingTransfer = !!transfer || !!transferDefaults;
  const [kind, setKind] = useState<Kind>(startAs ?? (editingTransfer ? 'transfer' : (transaction?.type ?? 'expense')));
  const editing = !!transaction || !!transfer;
  const title = transfer
    ? 'Editar transferência'
    : transferDefaults?.invoice
      ? 'Pagar fatura'
      : transaction
        ? 'Editar transação'
        : 'Nova transação';

  // Trava a rolagem da página por baixo
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  return (
    <div className="bg-background fixed inset-0 z-[70] flex flex-col" role="dialog" aria-modal aria-label={title}>
      <header className="flex shrink-0 items-center px-2 pt-[calc(env(safe-area-inset-top)+0.75rem)]">
        <button type="button" aria-label="Fechar" onClick={onClose} className="text-muted-foreground flex size-11 items-center justify-center">
          <X className="size-[22px]" />
        </button>
        <h1 className="flex-1 text-center text-base font-semibold">{title}</h1>
        <span className="w-11" />
      </header>

      {!editing && !transferDefaults && (
        <MSegmented<Kind>
          className="mx-5 mt-3 shrink-0"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'expense', label: 'Despesa' },
            { value: 'income', label: 'Receita' },
            { value: 'transfer', label: 'Transferência' },
          ]}
        />
      )}

      {kind === 'transfer' ? (
        <div className="flex-1 overflow-y-auto px-5 pt-5 pb-[calc(2rem+env(safe-area-inset-bottom))]">
          <TransferForm transfer={transfer} defaults={transferDefaults} onDone={onClose} />
        </div>
      ) : (
        <TxForm key={kind} type={kind} transaction={transaction} onClose={onClose} />
      )}
    </div>
  );
}

function TxForm({ type, transaction, onClose }: { type: TransactionType; transaction?: Transaction; onClose: () => void }) {
  const { data: accounts } = useAccounts();
  const { data: categories } = useCategories();
  const { data: usage } = useCategoryUsage();
  const cat = useCategoryLookup();
  const tagLookup = useTagLookup();
  const save = useSaveTransaction();
  const createInstallments = useCreateInstallments();
  const remove = useDeleteTransaction();
  const today = todayISO();
  const yesterday = addDays(today, -1);

  const usable = useMemo(
    () => accounts?.filter((a) => !a.archived || a.id === transaction?.account_id) ?? [],
    [accounts, transaction?.account_id],
  );

  const [cents, setCents] = useState(transaction ? String(Math.round(transaction.amount * 100)) : '');
  const [description, setDescription] = useState(transaction?.description ?? '');
  const [categoryId, setCategoryId] = useState(transaction?.type === type ? transaction.category_id : '');
  const [accountId, setAccountId] = useState(transaction?.account_id ?? '');
  const [date, setDate] = useState(transaction?.date ?? today);
  const [parts, setParts] = useState(1);
  const [tags, setTags] = useState(
    () => transaction?.tagIds.map((id) => tagLookup.get(id)?.name).filter(Boolean).join(', ') ?? '',
  );
  const [notes, setNotes] = useState(transaction?.notes ?? '');
  const [projectId, setProjectId] = useState(transaction?.project_id ?? '');
  const { data: projects } = useProjects();
  const projectOptions = projects?.filter((p) => !p.archived || p.id === transaction?.project_id) ?? [];
  const [paidChoice, setPaidChoice] = useState<boolean | null>(transaction ? transaction.paid : null);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);

  // Conta padrão: a última usada neste aparelho, senão a primeira ativa
  const selectedAccount =
    accountId ||
    (() => {
      try {
        const last = localStorage.getItem('pocket:last-account');
        if (last && usable.some((a) => a.id === last)) return last;
      } catch {
        /* sem storage */
      }
      return usable[0]?.id ?? '';
    })();
  const account = usable.find((a) => a.id === selectedAccount);
  const card = isCard(account) ? account : undefined;
  const paid = paidChoice ?? !!card;
  const value = fromCents(cents);
  const canSplit = !transaction && type === 'expense';
  const n = canSplit ? parts : 1;
  const firstInvoice = card?.closing_day && card.due_day ? invoiceFor(date, card) : null;

  // Mais usadas: as 4 subcategorias do tipo com mais lançamentos
  const quick = useMemo(() => {
    const list = (categories ?? []).filter((c) => c.type === type && c.parent_id && !c.archived);
    return list
      .map((c) => ({ c, n: usage?.get(c.id) ?? 0 }))
      .sort((a, b) => b.n - a.n)
      .slice(0, 4)
      .map((x) => x.c);
  }, [categories, usage, type]);

  const chosen = cat.get(categoryId);
  const busy = save.isPending || createInstallments.isPending || remove.isPending;

  if (accounts && usable.length === 0)
    return (
      <div className="space-y-4 p-5 text-sm">
        <p className="text-muted-foreground">Você precisa de pelo menos uma conta para lançar transações.</p>
        <Link to="/contas" onClick={onClose} className="text-primary">
          Cadastrar conta
        </Link>
      </div>
    );

  async function submit(again: boolean) {
    if (value <= 0) return setError('Informe um valor maior que zero.');
    if (!selectedAccount) return setError('Escolha uma conta.');
    if (!categoryId) return setError('Escolha uma categoria.');
    setError(null);
    const tagList = [...new Set(tags.split(',').map(normalizeTag).filter(Boolean))];
    try {
      if (n > 1) {
        await createInstallments.mutateAsync({
          accountId: selectedAccount,
          categoryId,
          amount: Math.round(value * n * 100) / 100,
          installments: n,
          date,
          description: description.trim() || null,
          tags: tagList,
          notes: notes.trim() || null,
          firstPaid: card ? null : paid,
          projectId: projectId || null,
        });
      } else {
        await save.mutateAsync({
          id: transaction?.id,
          type,
          amount: value,
          description: description.trim() || null,
          date,
          account_id: selectedAccount,
          category_id: categoryId,
          notes: notes.trim() || null,
          tags: tagList,
          // Na edição mantém a fatura escolhida; no novo, o banco calcula pela data
          invoice_month: transaction && card ? transaction.invoice_month : null,
          paid,
          project_id: projectId || null,
          // Projeto vale para a compra inteira: mudou numa parcela, muda em todas
          projectToGroup:
            transaction?.installment_group && (projectId || null) !== transaction.project_id
              ? transaction.installment_group
              : null,
        });
      }
      try {
        localStorage.setItem('pocket:last-account', selectedAccount);
      } catch {
        /* sem storage */
      }
      if (!again) return onClose();
      setCents('');
      setDescription('');
      setTags('');
      setNotes('');
      setParts(1);
      amountRef.current?.focus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar.');
    }
  }

  async function onDelete(all: boolean) {
    if (!transaction) return;
    await remove.mutateAsync({ id: transaction.id, group: all ? transaction.installment_group : null });
    onClose();
  }

  const isOther = date !== today && date !== yesterday;
  const mainLabel =
    n > 1 ? `Lançar ${n} parcelas` : transaction ? 'Salvar' : type === 'income' ? 'Lançar receita' : 'Lançar despesa';

  return (
    <>
      <div className="flex-1 overflow-y-auto pb-6">
        {/* Valor */}
        <label className="block px-5 pt-7 pb-2 text-center">
          <span className="text-muted-foreground text-xs">Valor{n > 1 ? ' da parcela' : ''}</span>
          <span className="relative mt-1 block">
            <span
              className={cn(
                'money block text-[52px] leading-[60px] font-semibold tracking-[-0.03em]',
                type === 'income' && value > 0 && 'text-success',
                value === 0 && 'text-muted-foreground/60',
              )}
            >
              <span className="text-muted-foreground align-[10px] text-[22px] font-medium">R$ </span>
              {fmt(value)}
            </span>
            <input
              ref={amountRef}
              inputMode="numeric"
              autoFocus={!transaction}
              aria-label="Valor"
              value={cents}
              onChange={(e) => setCents(e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 11))}
              className="absolute inset-0 w-full cursor-text opacity-0"
            />
          </span>
          {n > 1 && value > 0 && (
            <span className="text-muted-foreground mt-1.5 block text-xs">
              {n}x de {fmt(value)} · total {fmt(value * n)}
            </span>
          )}
        </label>

        <div className="mx-5 mt-4 border-t">
          <Row label="Descrição" as="label">
            <input
              value={description}
              maxLength={200}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={type === 'expense' ? 'Ex.: Supermercado' : 'Ex.: Salário'}
              className="placeholder:text-muted-foreground/60 min-w-0 flex-1 bg-transparent text-[15px] outline-none"
            />
          </Row>

          <button type="button" onClick={() => setPicking(true)} className="flex min-h-[52px] w-full items-center gap-3 border-b text-left">
            <span className="text-muted-foreground w-[92px] shrink-0 text-sm">Categoria</span>
            <span className="flex min-w-0 flex-1 items-center gap-2 text-[15px]">
              {chosen ? (
                <>
                  <Dot color={cat.colorOf(chosen)} />
                  <span className="truncate">{chosen.name}</span>
                </>
              ) : (
                <span className="text-muted-foreground/60">Escolher</span>
              )}
            </span>
            <ChevronRight className="text-muted-foreground size-4" />
          </button>
          {quick.length > 0 && (
            <div className="flex flex-wrap gap-1.5 border-b pt-2.5 pb-3 pl-[104px]">
              <span className="w-full text-xs text-[#8e8e93]">Mais usadas</span>
              {quick.map((c) => (
                <MChip key={c.id} active={c.id === categoryId} onClick={() => setCategoryId(c.id)}>
                  {c.name}
                </MChip>
              ))}
            </div>
          )}

          <div role="radiogroup" aria-label="Conta" className="border-b py-3">
            <span className="text-muted-foreground mb-2.5 block text-sm">Conta</span>
            <div className="flex flex-wrap gap-1.5">
              {usable.map((a) => (
                <MChip key={a.id} role="radio" aria-checked={a.id === selectedAccount} active={a.id === selectedAccount} onClick={() => setAccountId(a.id)}>
                  <Dot color={a.color} />
                  {a.name}
                </MChip>
              ))}
            </div>
          </div>

          <Row label="Data">
            <div className="flex flex-1 gap-1.5">
              <MChip active={date === today} onClick={() => setDate(today)}>
                Hoje
              </MChip>
              <MChip active={date === yesterday} onClick={() => setDate(yesterday)}>
                Ontem
              </MChip>
              <span className="relative">
                <MChip active={isOther} onClick={() => dateRef.current?.showPicker?.()}>
                  {isOther ? ddmm(date) : 'Outra'}
                </MChip>
                <input
                  ref={dateRef}
                  type="date"
                  aria-label="Outra data"
                  value={date}
                  onChange={(e) => e.target.value && setDate(e.target.value)}
                  className="absolute inset-0 opacity-0"
                />
              </span>
            </div>
          </Row>

          {canSplit && (
            <Row label="Parcelas">
              <div className="border-input flex items-center rounded-lg border">
                <button type="button" aria-label="Menos parcelas" onClick={() => setParts(Math.max(1, parts - 1))} className="text-muted-foreground h-[34px] w-10 text-lg">
                  −
                </button>
                <span className="min-w-8 text-center text-[15px] font-semibold">{parts}x</span>
                <button type="button" aria-label="Mais parcelas" onClick={() => setParts(Math.min(72, parts + 1))} className="text-muted-foreground h-[34px] w-10 text-lg">
                  +
                </button>
              </div>
              <span className="text-muted-foreground flex-1 text-right text-xs">
                {firstInvoice
                  ? n > 1
                    ? `fatura ${invoiceLabel(firstInvoice)} até ${invoiceLabel(shiftMonth(firstInvoice, n - 1))}`
                    : `fatura ${invoiceLabel(firstInvoice)}`
                  : n > 1
                    ? 'mês a mês'
                    : ''}
              </span>
            </Row>
          )}

          <Row label="Tags" as="label">
            <input
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="viagem, trabalho…"
              className="placeholder:text-muted-foreground/60 min-w-0 flex-1 bg-transparent text-[15px] outline-none"
            />
          </Row>

          {(projectOptions.length > 0 || projectId) && (
            <Row label="Projeto" as="label">
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className={cn(
                  'min-w-0 flex-1 appearance-none bg-transparent text-[15px] outline-none',
                  !projectId && 'text-muted-foreground/60',
                )}
              >
                <option value="">Nenhum</option>
                {projectOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <ChevronRight className="text-muted-foreground size-4" />
            </Row>
          )}

          {!card && (
            <div className="flex min-h-[52px] items-center gap-3 border-b">
              <span className="flex-1 text-[15px]">{type === 'income' ? 'Já recebida' : 'Já paga'}</span>
              <MSwitch on={paid} onChange={setPaidChoice} label={type === 'income' ? 'Já recebida' : 'Já paga'} />
            </div>
          )}

          <Row label="Observação" as="label">
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="opcional"
              className="placeholder:text-muted-foreground/60 min-w-0 flex-1 bg-transparent text-[15px] outline-none"
            />
          </Row>
        </div>

        {transaction && (
          <div className="mx-5 mt-5">
            {!confirmDelete ? (
              <button type="button" onClick={() => setConfirmDelete(true)} className="text-destructive h-11 text-[15px]">
                Excluir transação
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-muted-foreground text-sm">Excluir?</span>
                <MChip onClick={() => onDelete(false)} className="border-destructive text-destructive">
                  {transaction.installment_group ? 'Só esta parcela' : 'Sim, excluir'}
                </MChip>
                {transaction.installment_group && (
                  <MChip onClick={() => onDelete(true)} className="border-destructive text-destructive">
                    Todas as parcelas
                  </MChip>
                )}
                <MChip onClick={() => setConfirmDelete(false)}>Cancelar</MChip>
              </div>
            )}
          </div>
        )}
        {n > 1 && <p className="mx-5 mt-3 text-sm font-medium" aria-live="polite">
          Total R$ {fmt(value)} · {n} parcelas
          {firstInvoice && ' · ' + invoiceLabel(firstInvoice) + ' a ' + invoiceLabel(shiftMonth(firstInvoice, n - 1))}
          {projectId && ' · ' + projectOptions.find(p => p.id === projectId)?.name}
        </p>}
        {error && <p className="text-destructive mx-5 mt-3 text-sm">{error}</p>}
      </div>

      <div className="flex shrink-0 gap-2 border-t border-[var(--muted)] px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        {!transaction && (
          <button
            type="button"
            disabled={busy}
            onClick={() => submit(true)}
            className="border-input h-12 shrink-0 rounded-[10px] border px-4 text-[15px] font-medium disabled:opacity-50"
          >
            Salvar e outra
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => submit(false)}
          className="bg-foreground text-background h-12 flex-1 rounded-[10px] text-[15px] font-semibold disabled:opacity-50"
        >
          {busy ? 'Salvando…' : mainLabel}
        </button>
      </div>

      {picking && (
        <CategoryPicker
          type={type}
          value={categoryId}
          onPick={(id) => {
            setCategoryId(id);
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </>
  );
}

function Row({ label, children, as = 'div' }: { label: string; children: ReactNode; as?: 'div' | 'label' }) {
  const C = as;
  return (
    <C className="flex min-h-[52px] items-center gap-3 border-b">
      <span className="text-muted-foreground w-[92px] shrink-0 text-sm">{label}</span>
      {children}
    </C>
  );
}

/** Folha com todas as subcategorias, agrupadas pela categoria-pai, com busca */
export function CategoryPicker({
  type,
  value,
  onPick,
  onClose,
}: {
  type: TransactionType;
  value: string;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const { data: categories } = useCategories();
  const cat = useCategoryLookup();
  const [q, setQ] = useState('');
  const groups = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = (categories ?? []).filter((c) => c.type === type);
    return list
      .filter((p) => !p.parent_id && !p.archived)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => ({
        p,
        children: list
          .filter((c) => c.parent_id === p.id && (!c.archived || c.id === value))
          .filter((c) => !term || c.name.toLowerCase().includes(term) || p.name.toLowerCase().includes(term))
          .sort((a, b) => a.name.localeCompare(b.name)),
      }))
      .filter((g) => g.children.length > 0);
  }, [categories, type, q, value]);

  return (
    <div className="fixed inset-0 z-[80]" role="dialog" aria-modal aria-label="Categoria">
      <button type="button" aria-label="Fechar" className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="bg-card absolute inset-x-0 bottom-0 flex max-h-[85svh] flex-col rounded-t-2xl border-t">
        <div className="shrink-0 px-5 pt-2">
          <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-[#48484a]" />
          <input
            autoFocus
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar categoria"
            className="bg-background placeholder:text-muted-foreground h-10 w-full rounded-[10px] border px-3 text-sm outline-none"
          />
        </div>
        <div className="flex-1 overflow-y-auto pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {groups.map(({ p, children }) => {
            const Icon = p.icon ? categoryIcons[p.icon] : undefined;
            return (
              <div key={p.id} className="pt-3">
                <p className="text-muted-foreground flex items-center gap-2 px-5 pb-1 text-xs font-medium">
                  {Icon ? <Icon className="size-3.5" style={{ color: cat.colorOf(p) }} /> : <Dot color={cat.colorOf(p)} />}
                  {p.name}
                </p>
                {children.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onPick(c.id)}
                    className="active:bg-muted flex h-11 w-full items-center gap-3 border-t px-5 text-left text-[15px]"
                  >
                    <span className="flex-1 truncate">{c.name}</span>
                    {c.id === value && <Check className="text-primary size-4" />}
                  </button>
                ))}
              </div>
            );
          })}
          {groups.length === 0 && <p className="text-muted-foreground px-5 py-8 text-center text-sm">Nenhuma categoria.</p>}
        </div>
      </div>
    </div>
  );
}

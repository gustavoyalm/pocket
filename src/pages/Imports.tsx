import { QueryIssue } from '@/components/QueryIssue';
import { ready, safeBatch, pendingReasons } from '@/lib/approval';
import { reviewDuplicate } from '@/lib/reviewDuplicate';
import { useMemo, useState, type KeyboardEvent } from 'react';
import { AlertTriangle, Check, Link2, RefreshCw, RotateCcw, X } from 'lucide-react';
import { useAccounts } from '@/lib/accounts';
import { formatInvoice, invoiceFor, isCard } from '@/lib/cards';
import { useCategoryLookup } from '@/lib/categories';
import { useCategoryRules } from '@/lib/categoryRules';
import { formatShortDate } from '@/lib/dates';
import {
  useAddCardFinal,
  useApproveImports,
  useImportItems,
  useSetImportStatus,
  useSyncPluggy,
  useUpdateImportItems,
  purchaseTime,
  samePurchase,
  spentOn,
  type ImportItem,
  type ImportStatus,
  type SyncResult,
} from '@/lib/imports';
import { normalizeTag } from '@/lib/tags';
import { cn, formatMoney } from '@/lib/utils';
import { CategoryCombobox } from '@/components/CategoryCombobox';
import { PageHeader } from '@/components/PageHeader';
import { PluggySetup } from '@/components/PluggySetup';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Table, Td, Th, THead, Tr } from '@/components/ui/table';
import { useIsMobile } from '@/lib/useMediaQuery';
import { ImportsMobile } from './mobile/ImportsMobile';

const tabs: Record<ImportStatus, string> = { pending: 'Pendentes', approved: 'Aprovadas', rejected: 'Rejeitadas' };

const cellInput =
  'h-7 w-full rounded-md border border-border bg-background/60 px-2 text-xs outline-none focus:border-ring focus:ring-1 focus:ring-ring';

export function Imports() {
  return useIsMobile() ? <ImportsMobile /> : <ImportsDesktop />;
}

function ImportsDesktop() {
  const [tab, setTab] = useState<ImportStatus>('pending');
  const [setupOpen, setSetupOpen] = useState(false);
  const { data: items, isLoading, error, refetch } = useImportItems(tab);
  const pendingCount = useImportItems('pending').data?.length ?? 0;
  const sync = useSyncPluggy();

  return (
    <div className="space-y-3">
      <PageHeader
        title="Importações"
        actions={
          <>
            <Button size="sm" variant="outline" onClick={() => setSetupOpen(true)}>
              <Link2 />
              Conexões
            </Button>
            <Button size="sm" onClick={() => sync.mutate()} disabled={sync.isPending}>
              <RefreshCw className={cn(sync.isPending && 'animate-spin')} />
              {sync.isPending ? 'Buscando…' : 'Sincronizar agora'}
            </Button>
          </>
        }
      >
        <div className="inline-flex gap-0.5">
          {(Object.keys(tabs) as ImportStatus[]).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={tab === t}
              onClick={() => setTab(t)}
              className={cn(
                'text-muted-foreground rounded-sm px-3 py-1 text-xs font-medium transition-colors',
                tab === t && 'bg-primary/10 text-primary',
              )}
            >
              {tabs[t]}
              {t === 'pending' && pendingCount > 0 && (
                <span className="bg-primary text-primary-foreground ml-1.5 rounded-full px-1.5 text-[10px]">{pendingCount}</span>
              )}
            </button>
          ))}
        </div>
      </PageHeader>

      {sync.error && (
        <p className="text-destructive bg-destructive/10 rounded-md px-3 py-2 text-xs">
          Não foi possível sincronizar: {sync.error.message}
        </p>
      )}
      {sync.data && <SyncSummary result={sync.data} onSetup={() => setSetupOpen(true)} />}
      {error && <QueryIssue retry={() => refetch()}>Falha ao atualizar importações.</QueryIssue>}

      {error && !items ? null : isLoading ? (
        <div className="bg-muted/50 h-64 animate-pulse rounded-lg border" />
      ) : !items?.length ? (
        <div className="text-muted-foreground rounded-lg border border-dashed py-16 text-center text-sm">
          {tab === 'pending'
            ? 'Nada para revisar. As transações dos cartões chegam do Pluggy a cada 6 horas (ou em "Sincronizar agora") e aparecem aqui antes de entrar nas faturas. Só chegam transações a partir da fatura definida em cada cartão (Contas → cartão → "Importar a partir da fatura").'
            : `Nenhuma importação ${tabs[tab].toLowerCase()}.`}
        </div>
      ) : tab === 'pending' ? (
        <PendingTable items={items} />
      ) : (
        <DecidedTable items={items} status={tab} />
      )}

      <Dialog open={setupOpen} onClose={() => setSetupOpen(false)} title="Conexões do Pluggy" className="max-w-2xl">
        <PluggySetup />
      </Dialog>
    </div>
  );
}

/** Resultado da última sincronização: o que chegou de novo e os erros por conexão. */
function SyncSummary({ result, onSetup }: { result: SyncResult; onSetup: () => void }) {
  if (!result.conexoes) {
    return (
      <p className="bg-muted/50 rounded-md px-3 py-2 text-xs">
        Nenhuma conexão do Pluggy cadastrada.{' '}
        <button type="button" onClick={onSetup} className="text-primary font-medium hover:underline">
          Cadastrar conexão
        </button>
      </p>
    );
  }
  const list = result.resultados ?? [];
  const novos = list.reduce((s, r) => s + (r.novos ?? 0), 0);
  const failed = list.filter((r) => r.erro);
  return (
    <div className="bg-muted/50 space-y-1 rounded-md px-3 py-2 text-xs">
      <p>
        {novos > 0 ? (
          <>
            <strong>{novos}</strong> {novos === 1 ? 'transação nova' : 'transações novas'} para revisar.
          </>
        ) : (
          'Nenhuma transação nova.'
        )}{' '}
        <span className="text-muted-foreground">
          {list.reduce((s, r) => s + (r.cartoes ?? 0), 0)} cartões ·{' '}
          {list.reduce((s, r) => s + (r.repetidos ?? 0), 0)} já recebidas ·{' '}
          {list.reduce((s, r) => s + (r.ignorados ?? 0), 0)} ignoradas (antes do início ou pagamento de fatura)
        </span>
      </p>
      {failed.map((r) => (
        <p key={r.item} className="text-destructive break-words">
          Conexão {r.item.slice(0, 8)}…: {r.erro}
        </p>
      ))}
    </div>
  );
}

function PendingTable({ items }: { items: ImportItem[] }) {
  const { data: accounts } = useAccounts();
  const cards = accounts?.filter((a) => isCard(a) && !a.archived) ?? [];
  const update = useUpdateImportItems();
  const approve = useApproveImports();
  const setStatus = useSetImportStatus();
  const addFinal = useAddCardFinal();
  const cat = useCategoryLookup();
  const { data: rules } = useCategoryRules();
  // Sugestão de categoria vinda dos Parâmetros (só quando o item ainda não tem categoria)
  const ruleById = new Map(rules?.map((r) => [r.id, r]));
  const suggestionOf = (i: ImportItem) => (!i.category_id && i.suggested_rule_id ? ruleById.get(i.suggested_rule_id) : undefined);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reviewing, setReviewing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const selectedIds = useMemo(() => items.filter((i) => selected.has(i.id)).map((i) => i.id), [items, selected]);
  const chosen = items.filter(i => selected.has(i.id));
  const batch = safeBatch(chosen);
  const allSelected = selectedIds.length === items.length;

  function toggle(id: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function approveIds(ids: string[]) {
    if (reviewing || approve.isPending) return;
    setReviewing(true);
    setMessage(null);
    try {
      const item = ids.length === 1 ? items.find(i => i.id === ids[0]) : undefined;
      if (item?.possible_duplicate && !(await reviewDuplicate(item, cards.find(c => c.id === item.account_id)?.name ?? 'cartão'))) return;
      const n = await approve.mutateAsync(ids);
      const skipped = ids.length - n;
      setMessage(
        `${n} ${n === 1 ? 'transação aprovada' : 'transações aprovadas'}` +
          (skipped ? ` · ${skipped} ficaram pendentes (falta cartão ou categoria)` : ''),
      );
      setSelected(new Set());
    } catch (err) {
      setMessage(err instanceof Error ? `Erro: ${err.message}` : 'Erro ao aprovar.');
    } finally {
      setReviewing(false);
    }
  }

  // Complemento e tags valem para todas as parcelas pendentes da mesma compra
  const setNote = (item: ImportItem, note: string) =>
    update.mutate({ ids: samePurchase(item, items).map((i) => i.id), values: { note: note.trim() || null } });
  const setTags = (item: ImportItem, text: string) => {
    const tags: string[] = [];
    for (const part of text.split(',')) {
      const t = normalizeTag(part);
      if (t && !tags.some((x) => x.toLowerCase() === t.toLowerCase())) tags.push(t);
    }
    update.mutate({ ids: samePurchase(item, items).map((i) => i.id), values: { tags } });
  };

  const setCategory = (ids: string[], categoryId: string) =>
    update.mutate({ ids, values: { category_id: categoryId } });
  // Categoria em lote só faz sentido para itens do mesmo tipo (despesa x estorno)
  const selectedTypes = new Set(items.filter((i) => selected.has(i.id)).map((i) => i.type));
  const bulkType = selectedTypes.size === 1 ? [...selectedTypes][0] ?? undefined : undefined;

  return (
    <div className="space-y-2">
      <div className="flex min-h-8 flex-wrap items-center gap-2 text-xs">
        {selectedIds.length > 0 ? (
          <>
            <span className="text-muted-foreground">{selectedIds.length} selecionadas</span>
            <div className="w-72">
              <CategoryCombobox
                value=""
                onChange={(id) => bulkType && setCategory(selectedIds, id)}
                type={bulkType}
                placeholder={bulkType ? 'Categoria para as selecionadas…' : 'Selecione só despesas ou só estornos'}
                className={cellInput}
              />
            </div>
            <span className="text-xs">{pendingReasons(chosen)}</span>
            <Button size="sm" className="h-7" disabled={!batch.length || reviewing || approve.isPending} onClick={() => approveIds(batch.map(i => i.id))}>
              <Check />
              Aprovar {batch.length}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7"
              disabled={setStatus.isPending}
              onClick={() => {
                setStatus.mutate({ ids: selectedIds, status: 'rejected' });
                setSelected(new Set());
              }}
            >
              <X />
              Rejeitar
            </Button>
          </>
        ) : (
          <span className="text-muted-foreground">
            Confira cartão e categoria e aprove. Para dar a mesma categoria a vários itens, selecione-os.
          </span>
        )}
        {message && <span className={cn('ml-auto', message.startsWith('Erro') ? 'text-destructive' : 'text-success')}>{message}</span>}
      </div>

      <Table resizeId="imports-review">
        <THead>
          <tr>
            <Th className="w-9 min-w-9 pr-0">
              <input
                type="checkbox"
                aria-label="Selecionar todas"
                checked={allSelected}
                onChange={() => setSelected(allSelected ? new Set() : new Set(items.map((i) => i.id)))}
                className="accent-primary"
              />
            </Th>
            <Th col="date" minWidth={72} className="w-32 min-w-32" title="Data e hora da compra, horário de Brasília (mais recente primeiro)">Compra</Th>
            <Th flex>Descrição</Th>
            <Th col="invoice" minWidth={56} className="w-20 min-w-20" title="Fatura em que vai entrar">Fatura</Th>
            <Th col="card" minWidth={96} className="w-64 min-w-64">Cartão</Th>
            <Th col="category" minWidth={120} className="w-64 min-w-64 2xl:w-72 2xl:min-w-72">Categoria · tags</Th>
            <Th col="value" minWidth={72} className="w-28 min-w-28 text-right">Valor</Th>
            <Th className="w-20 min-w-20">
              <span className="sr-only">Ações</span>
            </Th>
          </tr>
        </THead>
        <tbody>
          {items.map((i) => {
            const card = cards.find((c) => c.id === i.account_id);
            const finalMissing = !!card && !!i.card_final && !card.card_finals.includes(i.card_final);
            const purchase = spentOn(i);
            const { date, weekday } = formatShortDate(purchase);
            const time = purchaseTime(i);
            // Fatura: a informada pelo banco; sem ela, calculada pelo fechamento do cartão escolhido
            const bankInvoice = i.invoice_month?.slice(0, 7) ?? null;
            const invoice = bankInvoice ?? (card ? invoiceFor(i.date!, card) : null);
            return (
              <Tr key={i.id} className={cn(selected.has(i.id) && 'bg-accent/40')}>
                <Td className="pr-0">
                  <input
                    type="checkbox"
                    aria-label={`Selecionar ${i.description}`}
                    checked={selected.has(i.id)}
                    onChange={() => toggle(i.id)}
                    className="accent-primary"
                  />
                </Td>
                <Td className="money text-xs whitespace-nowrap" title={time ? undefined : 'O banco não informou o horário desta compra'}>
                  {date}/{purchase.slice(2, 4)} {time ?? <span className="text-muted-foreground">{weekday}</span>}
                </Td>
                <Td className="w-full max-w-0 py-1.5">
                  <div className="flex items-center gap-2 overflow-hidden">
                    <span className="truncate" title="Texto do banco (não é alterado)">
                      {i.description}
                    </span>
                    {i.installment_total && (
                      <span className="money text-muted-foreground shrink-0 rounded border px-1 text-[11px] leading-4">
                        {i.installment_number}/{i.installment_total}
                      </span>
                    )}
                    {i.type === 'income' && <span className="text-success shrink-0 text-[11px]">estorno/crédito</span>}
                    {i.possible_duplicate && (
                      <span
                        className="flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground"
                        title="Já existe neste cartão uma transação com o mesmo valor e data próxima"
                      >
                        <AlertTriangle className="size-3" />
                        possível duplicada
                      </span>
                    )}
                  </div>
                  <div className="mt-1">
                    <DraftInput
                      value={i.note ?? ''}
                      onSave={(v) => setNote(i, v)}
                      placeholder="+ complemento da descrição"
                      title={
                        i.installment_total
                          ? 'Vai depois do texto do banco: "banco | complemento". Vale para todas as parcelas desta compra.'
                          : 'Vai depois do texto do banco: "banco | complemento".'
                      }
                      maxLength={200}
                      className={cellInput}
                    />
                  </div>
                </Td>
                <Td
                  className="money text-xs whitespace-nowrap"
                  title={
                    invoice
                      ? `Vai para a fatura de ${formatInvoice(invoice)} (${bankInvoice ? 'informada pelo banco' : 'calculada pelo fechamento do cartão'})`
                      : 'Escolha o cartão para calcular a fatura'
                  }
                >
                  {invoice ? (
                    <>
                      <span className="text-muted-foreground">→ </span>
                      {formatInvoice(invoice)}
                    </>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </Td>
                <Td>
                  <select
                    aria-label="Cartão"
                    title={card?.name}
                    value={i.account_id ?? ''}
                    onChange={(e) => update.mutate({ ids: [i.id], values: { account_id: e.target.value || null } })}
                    className={cn(cellInput, '[&_option]:bg-card', !i.account_id && 'border-destructive text-muted-foreground')}
                  >
                    <option value="">{i.card_final ? `Final ${i.card_final}: escolher…` : 'Escolher cartão…'}</option>
                    {cards.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  {finalMissing && (
                    <button
                      type="button"
                      className="text-muted-foreground hover:text-foreground mt-0.5 block text-[11px] underline-offset-2 hover:underline"
                      disabled={addFinal.isPending}
                      onClick={() => addFinal.mutate({ accountId: card.id, final: i.card_final! })}
                    >
                      salvar final {i.card_final} neste cartão
                    </button>
                  )}
                </Td>
                <Td className="py-1.5">
                  <div className="flex flex-col gap-1">
                  <CategoryCombobox
                    value={i.category_id ?? ''}
                    onChange={(id) => setCategory([i.id], id)}
                    type={i.type ?? undefined}
                    placeholder="Escolher categoria…"
                    className={cn(cellInput, !i.category_id && 'border-destructive')}
                  />
                  {suggestionOf(i) && (
                    <button
                      type="button"
                      title={`Regra: ${suggestionOf(i)!.op === 'equals' ? 'é igual a' : 'contém'} ${suggestionOf(i)!.pattern}`}
                      onClick={() => setCategory([i.id], suggestionOf(i)!.category_id)}
                      className="text-primary w-fit text-left text-[11px] hover:underline"
                    >
                      sugestão: {cat.get(suggestionOf(i)!.category_id)?.name} · usar
                    </button>
                  )}
                  <DraftInput
                    value={(i.tags ?? []).join(', ')}
                    onSave={(v) => setTags(i, v)}
                    placeholder="tags, separadas por vírgula"
                    title={i.installment_total ? 'Vale para todas as parcelas desta compra.' : undefined}
                    className={cellInput}
                  />
                  </div>
                </Td>
                <Td className={cn('money text-right font-medium', i.type === 'income' ? 'text-success' : 'text-destructive')}>
                  {i.type === 'income' ? '+' : '−'}
                  {formatMoney(i.amount)}
                </Td>
                <Td>
                  <div className="flex justify-end gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      className="text-success size-7"
                      disabled={!ready(i) || reviewing || approve.isPending}
                      title={ready(i) ? 'Aprovar' : 'Escolha o cartão e a categoria para aprovar'}
                      aria-label="Aprovar"
                      onClick={() => approveIds([i.id])}
                    >
                      <Check />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="text-muted-foreground hover:text-destructive size-7"
                      title="Rejeitar"
                      aria-label="Rejeitar"
                      onClick={() => setStatus.mutate({ ids: [i.id], status: 'rejected' })}
                    >
                      <X />
                    </Button>
                  </div>
                </Td>
              </Tr>
            );
          })}
        </tbody>
      </Table>
    </div>
  );
}

function DecidedTable({ items, status }: { items: ImportItem[]; status: Exclude<ImportStatus, 'pending'> }) {
  const { data: accounts } = useAccounts();
  const categories = useCategoryLookup();
  const setStatus = useSetImportStatus();
  const accountName = (id: string | null) => accounts?.find((a) => a.id === id)?.name;

  return (
    <Table resizeId="imports-decided">
      <THead>
        <tr>
          <Th col="date" minWidth={72} className="w-32 min-w-32">Compra</Th>
          <Th flex>Descrição</Th>
          <Th col="card" minWidth={72} className="w-48 min-w-48">Cartão</Th>
          <Th col="category" minWidth={80} className="w-56 min-w-56">Categoria</Th>
          <Th col="value" minWidth={72} className="w-32 min-w-32 text-right">Valor</Th>
          {status === 'rejected' && <Th className="w-28 min-w-28" />}
        </tr>
      </THead>
      <tbody>
        {items.map((i) => {
          const sub = categories.get(i.category_id);
          const parent = categories.parentOf(sub);
          return (
            <Tr key={i.id}>
              <Td className="money text-xs whitespace-nowrap">
                {formatShortDate(spentOn(i)).date}/{spentOn(i).slice(2, 4)}{' '}
                {purchaseTime(i) ?? ''}
              </Td>
              <Td className="w-full max-w-0">
                <span className="block truncate">
                  {i.description}
                  {i.note && <span className="text-muted-foreground"> | {i.note}</span>}
                  {!!i.tags?.length && <span className="text-muted-foreground ml-2 text-xs">{i.tags.join(', ')}</span>}
                </span>
              </Td>
              <Td className="text-muted-foreground max-w-0 truncate text-xs">{accountName(i.account_id) ?? (i.card_final ? `final ${i.card_final}` : '—')}</Td>
              <Td className="max-w-0 truncate text-xs">
                {sub ? (
                  <>
                    {parent && <span className="text-muted-foreground">{parent.name} › </span>}
                    {sub.name}
                  </>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </Td>
              <Td className="money text-right">{formatMoney(i.amount)}</Td>
              {status === 'rejected' && (
                <Td className="text-right">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6"
                    onClick={() => setStatus.mutate({ ids: [i.id], status: 'pending' })}
                  >
                    <RotateCcw />
                    Restaurar
                  </Button>
                </Td>
              )}
            </Tr>
          );
        })}
      </tbody>
    </Table>
  );
}

/** Campo de texto que só grava ao sair dele (Tab/clique fora) ou com Enter; Esc desfaz. */
function DraftInput({
  value,
  onSave,
  className,
  ...props
}: { value: string; onSave: (value: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [draft, setDraft] = useState(value);
  const [synced, setSynced] = useState(value);
  // Valor novo vindo do servidor (ex.: preenchido em outra parcela da mesma compra)
  if (value !== synced) {
    setSynced(value);
    setDraft(value);
  }
  const commit = () => {
    if (draft.trim() !== value.trim()) onSave(draft);
  };
  return (
    <input
      {...props}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          setDraft(value);
          e.currentTarget.blur();
        }
      }}
      className={className}
    />
  );
}

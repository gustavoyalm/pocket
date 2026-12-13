import { Link } from 'react-router-dom';
import { QueryIssue } from '@/components/QueryIssue';
import { ready, safeBatch, pendingReasons } from '@/lib/approval';
import { reviewDuplicate } from '@/lib/reviewDuplicate';
import { useMemo, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, Circle, Link2, RefreshCw, RotateCcw, Sparkles, X } from 'lucide-react';
import { CategoryPicker } from '@/components/mobile/TransactionSheet';
import { Dot, MDayLabel, MHeader, MList, MNote, MTabs, fmt, invoiceLabel } from '@/components/mobile/m';
import { PluggySetup } from '@/components/PluggySetup';
import { Dialog } from '@/components/ui/dialog';
import { useAccounts } from '@/lib/accounts';
import { invoiceFor, isCard } from '@/lib/cards';
import { useCategoryLookup } from '@/lib/categories';
import { useCategoryRules } from '@/lib/categoryRules';
import { formatDay } from '@/lib/dates';
import {
  purchaseTime,
  spentOn,
  useApproveImports,
  useImportItems,
  usePluggyItems,
  useSetImportStatus,
  useSyncPluggy,
  useUpdateImportItems,
  type ImportItem,
  type ImportStatus,
} from '@/lib/imports';
import { cn } from '@/lib/utils';

const dayFmt = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });
function dayHeader(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  const label = dayFmt.format(new Date(y, m - 1, d)).replace(/\./g, '').replace(' de ', ' ');
  const rel = formatDay(iso);
  return rel === 'Hoje' || rel === 'Ontem' ? `${rel}, ${label}` : `${rel}`;
}

function ago(ts: string | null | undefined) {
  if (!ts) return null;
  const min = Math.round((Date.now() - Date.parse(ts)) / 60_000);
  if (min < 60) return `há ${Math.max(1, min)} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `há ${h} h`;
  return `há ${Math.round(h / 24)} dias`;
}

export function ImportsMobile() {
  const [tab, setTab] = useState<ImportStatus>('pending');
  const [setupOpen, setSetupOpen] = useState(false);
  const { data: items, isLoading, error, refetch } = useImportItems(tab);
  const pending = useImportItems('pending').data ?? [];
  const { data: conns } = usePluggyItems();
  const sync = useSyncPluggy();

  const lastSync = conns?.map((c) => c.last_success_at).filter(Boolean).sort().at(-1);
  const pendingTotal = pending.reduce((s, i) => s + (i.type === 'income' ? -i.amount : i.amount), 0);

  return (
    <div className="pb-36">
      <MHeader
        title="Importações"
        back="/mais"
        right={
          <div className="flex">
            <button type="button" aria-label="Conexões" onClick={() => setSetupOpen(true)} className="text-muted-foreground flex size-11 items-center justify-center">
              <Link2 className="size-5" />
            </button>
            <button
              type="button"
              aria-label="Sincronizar agora"
              disabled={sync.isPending}
              onClick={() => sync.mutate()}
              className="text-muted-foreground flex size-11 items-center justify-center"
            >
              <RefreshCw className={cn('size-5', sync.isPending && 'animate-spin')} />
            </button>
          </div>
        }
      />
      <MNote className="mx-5 -mt-1">
        {pending.length} {pending.length === 1 ? 'pendente' : 'pendentes'} · R$ {fmt(pendingTotal)}
        {lastSync && ` · sincronizado ${ago(lastSync)}`}
      </MNote>
      {sync.error && <p className="text-destructive mx-5 mt-2 text-xs">Não foi possível sincronizar: {sync.error.message}</p>}
      {sync.data && (
        <p className="text-success mx-5 mt-2 text-xs">
          {(() => {
            const n = (sync.data.resultados ?? []).reduce((s, r) => s + (r.novos ?? 0), 0);
            return n ? `${n} ${n === 1 ? 'transação nova' : 'transações novas'} para revisar.` : 'Nenhuma transação nova.';
          })()}
        </p>
      )}

      <MTabs<ImportStatus>
        className="mx-5 mt-4"
        value={tab}
        onChange={setTab}
        options={[
          {
            value: 'pending',
            label: (
              <>
                Pendentes
                {pending.length > 0 && <span className="text-muted-foreground text-[13px] font-normal">{pending.length}</span>}
              </>
            ),
          },
          { value: 'approved', label: 'Aprovadas' },
          { value: 'rejected', label: 'Rejeitadas' },
        ]}
      />

      {error && <QueryIssue retry={() => refetch()}>Falha ao atualizar importações.</QueryIssue>}
      {error && !items ? null : isLoading ? (
        <div className="bg-muted mx-4 mt-4 h-60 animate-pulse rounded-[22px]" />
      ) : !items?.length ? (
        <MNote className="px-5 py-12 text-center text-sm">
          {tab === 'pending'
            ? 'Nada para revisar. As compras dos cartões chegam do Pluggy a cada 6 horas (ou ao sincronizar) e aparecem aqui antes de entrar nas faturas.'
            : `Nenhuma importação ${tab === 'approved' ? 'aprovada' : 'rejeitada'}.`}
        </MNote>
      ) : tab === 'pending' ? (
        <PendingList items={items} />
      ) : (
        <DecidedList items={items} status={tab} />
      )}

      <Dialog open={setupOpen} onClose={() => setSetupOpen(false)} title="Conexões do Pluggy">
        <PluggySetup />
      </Dialog>
    </div>
  );
}

function groupByDay(items: ImportItem[]) {
  const out: { date: string; items: ImportItem[]; sum: number }[] = [];
  for (const i of items) {
    const d = spentOn(i);
    let g = out.find((x) => x.date === d);
    if (!g) out.push((g = { date: d, items: [], sum: 0 }));
    g.items.push(i);
    g.sum += i.type === 'income' ? -i.amount : i.amount;
  }
  return out;
}

function PendingList({ items }: { items: ImportItem[] }) {
  const { data: accounts } = useAccounts();
  const cards = accounts?.filter((a) => isCard(a) && !a.archived) ?? [];
  const cat = useCategoryLookup();
  const { data: rules } = useCategoryRules();
  const update = useUpdateImportItems();
  const approve = useApproveImports();
  // Sugestão de categoria vinda dos Parâmetros (só quando o item ainda não tem categoria)
  const ruleById = new Map(rules?.map((r) => [r.id, r]));
  const suggestionOf = (i: ImportItem) => (!i.category_id && i.suggested_rule_id ? ruleById.get(i.suggested_rule_id) : undefined);
  const withSuggestion = items.filter((i) => suggestionOf(i));
  function acceptSuggestions(list: ImportItem[]) {
    const byCategory = new Map<string, string[]>();
    for (const i of list) {
      const r = suggestionOf(i);
      if (r) byCategory.set(r.category_id, [...(byCategory.get(r.category_id) ?? []), i.id]);
    }
    for (const [category_id, ids] of byCategory) update.mutate({ ids, values: { category_id } });
  }
  const setStatus = useSetImportStatus();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [picking, setPicking] = useState<{ ids: string[]; type: 'expense' | 'income' } | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const groups = useMemo(() => groupByDay(items), [items]);
  const readyCount = items.filter(ready).length;
  const sel = items.filter((i) => selected.has(i.id));
  const target = sel.length ? sel : items;
  const targetReady = safeBatch(target);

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
      setMessage(`${n} ${n === 1 ? 'aprovada' : 'aprovadas'}`);
      setSelected(new Set());
    } catch (err) {
      setMessage(err instanceof Error ? `Erro: ${err.message}` : 'Erro ao aprovar.');
    } finally {
      setReviewing(false);
    }
  }

  return (
    <>
      {groups.map((g) => (
        <section key={g.date}>
          <MDayLabel right={`R$ ${fmt(g.sum)}`}>{dayHeader(g.date)}</MDayLabel>
          <MList className="mb-0">
          {g.items.map((i) => {
            const card = cards.find((c) => c.id === i.account_id);
            const c = cat.get(i.category_id);
            const suggestion = suggestionOf(i);
            const sc = suggestion ? cat.get(suggestion.category_id) : undefined;
            const invoice = i.invoice_month?.slice(0, 7) ?? (card?.closing_day && card.due_day ? invoiceFor(i.date!, card) : null);
            const time = purchaseTime(i);
            const title = i.note || i.description;
            return (
              <div key={i.id} className={cn('flex gap-3 border-b px-3.5 py-3', selected.has(i.id) && 'bg-accent/50')}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={selected.has(i.id)}
                  aria-label={`Selecionar ${title}`}
                  onClick={() => toggle(i.id)}
                  className={cn(
                    'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border',
                    selected.has(i.id) ? 'bg-primary border-primary text-primary-foreground' : 'border-input',
                  )}
                >
                  {selected.has(i.id) && <Check className="size-3.5" />}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="truncate text-[15px] font-medium">{title}</p>
                    <p className={cn('money shrink-0 text-[15px] font-semibold', i.type === 'income' && 'text-success')}>
                      {i.type === 'income' ? '+' : '−'} R$ {fmt(i.amount)}
                    </p>
                  </div>
                  <p className="text-muted-foreground mt-0.5 truncate text-xs">
                    {[time, card?.name ?? (i.card_final ? `final ${i.card_final}` : null), invoice && `fatura ${invoiceLabel(invoice)}`, i.note ? i.description : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {i.installment_total && (
                    <p className="text-muted-foreground text-xs">
                      Parcela {i.installment_number}/{i.installment_total} · total R$ {fmt(i.amount * i.installment_total)}
                    </p>
                  )}
                  {i.type === 'income' && <p className="text-success text-xs">estorno/crédito</p>}
                  {suggestion && <Link className="text-primary flex min-h-11 items-center text-xs" to={'/parametros?regra=' + suggestion.id}>
                    Regra “{suggestion.pattern}” · revisar e editar ›
                  </Link>}
                  {i.possible_duplicate && (
                    <p className="text-warning mt-0.5 flex items-center gap-1 text-xs">
                      <AlertTriangle className="size-3 shrink-0" />
                      Possível duplicada: já existe uma compra com o mesmo valor e data próxima
                    </p>
                  )}
                  {!card && (
                    <select
                      aria-label="Cartão"
                      value=""
                      onChange={(e) => update.mutate({ ids: [i.id], values: { account_id: e.target.value || null } })}
                      className="border-warning text-warning bg-background mt-2 h-9 w-full rounded-lg border border-dashed px-2 text-sm"
                    >
                      <option value="">{i.card_final ? `Final ${i.card_final}: escolher cartão…` : 'Escolher cartão…'}</option>
                      {cards.map((k) => (
                        <option key={k.id} value={k.id}>
                          {k.name}
                        </option>
                      ))}
                    </select>
                  )}
                  <div className="mt-2.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPicking({ ids: [i.id], type: i.type === 'income' ? 'income' : 'expense' })}
                      className={cn(
                        'flex h-9 min-w-0 items-center gap-2 rounded-lg border px-3 text-sm',
                        c ? 'border-input' : 'border-warning text-warning border-dashed',
                      )}
                    >
                      {c ? <Dot color={cat.colorOf(c)} /> : <Circle className="size-3" />}
                      <span className="truncate">{c?.name ?? (sc ? 'Outra…' : 'Sem categoria')}</span>
                      <ChevronDown className="text-muted-foreground size-4 shrink-0" />
                    </button>
                    {sc && suggestion && (
                      <button
                        type="button"
                        title={`Regra: ${suggestion.op === 'equals' ? 'é igual a' : 'contém'} ${suggestion.pattern}`}
                        onClick={() => update.mutate({ ids: [i.id], values: { category_id: suggestion.category_id } })}
                        className="text-primary flex h-9 min-w-0 items-center gap-1.5 rounded-lg border border-dashed border-primary bg-primary/10 px-2.5 text-sm"
                      >
                        <Sparkles className="size-3.5 shrink-0" />
                        <span className="truncate">{sc.name}</span>
                        <span className="text-xs opacity-75">usar</span>
                      </button>
                    )}
                    <span className="flex-1" />
                    <button
                      type="button"
                      aria-label="Rejeitar"
                      onClick={() => setStatus.mutate({ ids: [i.id], status: 'rejected' })}
                      className="border-input text-muted-foreground flex h-11 w-11 items-center justify-center rounded-lg border"
                    >
                      <X className="size-[18px]" />
                    </button>
                    <button
                      type="button"
                      aria-label={i.possible_duplicate ? 'Comparar e aprovar' : 'Aprovar'}
                      disabled={!ready(i) || reviewing || approve.isPending}
                      onClick={() => approveIds([i.id])}
                      className={cn(
                        'flex h-11 w-11 items-center justify-center rounded-lg',
                        ready(i) ? 'bg-foreground text-background' : 'border-input text-muted-foreground/50 border',
                      )}
                    >
                      <Check className="size-[18px]" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
          </MList>
        </section>
      ))}

      <div className="bg-background/90 backdrop-blur-xl border-t fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-40 flex items-center gap-3 px-5 py-2.5">
        <div className="text-muted-foreground min-w-0 flex-1 text-[13px]">
          {message ? (
            <span className={message.startsWith('Erro') ? 'text-destructive' : 'text-success'}>{message}</span>
          ) : sel.length ? (
            <span className="flex flex-wrap items-center gap-x-3">
              {pendingReasons(sel) && <span>{pendingReasons(sel)}</span>}
              {sel.length} {sel.length === 1 ? 'selecionada' : 'selecionadas'}
              {new Set(sel.map((i) => i.type)).size === 1 && (
                <button
                  type="button"
                  className="text-primary"
                  onClick={() => setPicking({ ids: sel.map((i) => i.id), type: sel[0].type === 'income' ? 'income' : 'expense' })}
                >
                  categoria
                </button>
              )}
              <button
                type="button"
                className="text-destructive"
                onClick={() => {
                  setStatus.mutate({ ids: sel.map((i) => i.id), status: 'rejected' });
                  setSelected(new Set());
                }}
              >
                rejeitar
              </button>
            </span>
          ) : withSuggestion.length ? (
            <span className="flex flex-wrap items-center gap-x-3">
              {pendingReasons(target) || readyCount + " prontos"}
              <button type="button" className="text-primary" onClick={() => acceptSuggestions(withSuggestion)}>
                usar {withSuggestion.length} {withSuggestion.length === 1 ? 'sugestão' : 'sugestões'}
              </button>
            </span>
          ) : (
            pendingReasons(target) || readyCount + " prontos"
          )}
        </div>
        <button
          type="button"
          disabled={!targetReady.length || reviewing || approve.isPending}
          onClick={() => approveIds(targetReady.map((i) => i.id))}
          className="bg-foreground text-background h-10 shrink-0 rounded-[10px] px-4 text-[15px] font-semibold disabled:opacity-50"
        >
          Aprovar {targetReady.length}
          {targetReady.length > 0 && <small className="block text-xs">R$ {fmt(targetReady.reduce((sum, i) => sum + (i.type === 'income' ? -i.amount : i.amount), 0))}</small>}
        </button>
      </div>

      {picking && (
        <CategoryPicker
          type={picking.type}
          value={picking.ids.length === 1 ? (items.find((i) => i.id === picking.ids[0])?.category_id ?? '') : ''}
          onPick={(id) => {
            update.mutate({ ids: picking.ids, values: { category_id: id } });
            setPicking(null);
          }}
          onClose={() => setPicking(null)}
        />
      )}
    </>
  );
}

function DecidedList({ items, status }: { items: ImportItem[]; status: 'approved' | 'rejected' }) {
  const { data: accounts } = useAccounts();
  const cat = useCategoryLookup();
  const setStatus = useSetImportStatus();
  const groups = useMemo(() => groupByDay(items), [items]);
  return (
    <>
      {groups.map((g) => (
        <section key={g.date}>
          <MDayLabel>{dayHeader(g.date)}</MDayLabel>
          <MList className="mb-0">
          {g.items.map((i) => {
            const c = cat.get(i.category_id);
            return (
              <div key={i.id} className="flex min-h-[60px] items-center gap-3 border-b px-3.5 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-medium">{i.note || i.description}</p>
                  <p className="text-muted-foreground truncate text-xs">
                    {[c?.name, accounts?.find((a) => a.id === i.account_id)?.name].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <p className={cn('money text-[15px] font-medium', i.type === 'income' && 'text-success')}>{fmt(i.amount)}</p>
                {status === 'rejected' && (
                  <button
                    type="button"
                    aria-label="Restaurar"
                    onClick={() => setStatus.mutate({ ids: [i.id], status: 'pending' })}
                    className="text-muted-foreground flex size-9 items-center justify-center"
                  >
                    <RotateCcw className="size-[18px]" />
                  </button>
                )}
              </div>
            );
          })}
          </MList>
        </section>
      ))}
    </>
  );
}

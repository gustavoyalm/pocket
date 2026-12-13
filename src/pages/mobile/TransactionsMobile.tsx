import { useSearchParams } from 'react-router-dom';
import { QueryIssue } from '@/components/QueryIssue';
import { useMemo, useState } from 'react';
import { ArrowLeftRight, Check, ChevronRight, Circle, Layers, ListFilter, Search, X } from 'lucide-react';
import { MChip, MDayLabel, MHeader, MList, MNote, MonthStepper, MPrimaryButton, MTabs, fmt, invoiceLabel, monthAbbr } from '@/components/mobile/m';
import { useTransactionDialog } from '@/components/TransactionDialog';
import { useAccounts } from '@/lib/accounts';
import { useCategories, useCategoryLookup } from '@/lib/categories';
import { categoryIcons } from '@/lib/categoryIcons';
import { formatDay, shiftMonth, todayISO } from '@/lib/dates';
import { useTagLookup } from '@/lib/tags';
import { useInstallments, useTransactions, type Transaction } from '@/lib/transactions';
import { useTransfers, type Transfer } from '@/lib/transfers';
import { cn } from '@/lib/utils';
import { daysInMonth } from '@/lib/myMonth';
import { PullToRefresh } from '@/components/mobile/PullToRefresh';

type Tab = 'all' | 'expense' | 'income' | 'transfer';
type Status = 'paid' | 'pending' | null;
/** 'inst': compra parcelada numa linha só (item = parcela que dá a data e a ordem; parts = parcelas do mês) */
type Row =
  | { kind: 'tx'; item: Transaction }
  | { kind: 'inst'; item: Transaction; parts: Transaction[] }
  | { kind: 'tr'; item: Transfer };

/** Descrição sem o "3/10" do fim que alguns bancos colocam */
const baseDescription = (d: string | null) => (d ?? '').replace(/\s*-?\s*(PARC(ELA)?\.?\s*)?\d{1,2}\s*\/\s*\d{1,2}\s*$/i, '').trim();

/**
 * Junta as parcelas da mesma compra que caem no mês numa linha só. Normalmente é uma parcela por mês,
 * mas alguns bancos (ex.: Inter) mandam todas as parcelas com a data da compra e cada uma solta.
 */
function groupInstallments(txs: Transaction[]): Row[] {
  const out: Row[] = [];
  const byKey = new Map<string, Extract<Row, { kind: 'inst' }>>();
  for (const t of txs) {
    if (!t.installment_total || t.installment_total < 2) {
      out.push({ kind: 'tx', item: t });
      continue;
    }
    const key = [t.account_id, t.type, t.purchased_at ?? t.date, baseDescription(t.description).toLowerCase(), t.installment_total].join('|');
    const g = byKey.get(key);
    if (g) {
      // Mesma parcela repetida (duas compras iguais no mesmo instante) não entra no mesmo grupo
      if (g.parts.some((p) => p.installment_number === t.installment_number)) {
        out.push({ kind: 'inst', item: t, parts: [t] });
        continue;
      }
      g.parts.push(t);
      g.parts.sort((a, b) => (a.installment_number ?? 0) - (b.installment_number ?? 0));
      g.item = g.parts[0];
    } else {
      const row = { kind: 'inst' as const, item: t, parts: [t] };
      byKey.set(key, row);
      out.push(row);
    }
  }
  return out;
}

const rowAmount = (r: Row) =>
  r.kind === 'inst' ? r.parts.reduce((s, p) => s + p.amount, 0) : r.item.amount;

const dayFull = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' });
function dayHeader(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  const label = dayFull.format(new Date(y, m - 1, d)).replace(/\./g, '').replace(' de ', ' ');
  const rel = formatDay(iso);
  return rel === 'Hoje' || rel === 'Ontem' ? `${rel}, ${label}` : label;
}

function daysBetween(a: string, b: string) {
  const [ya, ma, da] = a.split('-').map(Number);
  const [yb, mb, db] = b.split('-').map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86_400_000);
}

/** Pendência legível: "vence em 2 dias", "vence hoje", "atrasada", "a receber" */
function pendingText(t: Transaction, today: string) {
  if (t.paid || t.invoice_month) return null;
  if (t.type === 'income') return 'a receber';
  const d = daysBetween(today, t.date);
  if (d < 0) return 'atrasada';
  if (d === 0) return 'vence hoje';
  if (d === 1) return 'vence amanhã';
  return `vence em ${d} dias`;
}

export function TransactionsMobile({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const tx = useTransactions(month);
  const { data: transactions } = tx;
  const tr = useTransfers(month);
  const { data: transfers } = tr;
  const isLoading = tx.isLoading || tr.isLoading;
  const failed = tx.isError || tr.isError;
  const { data: accounts } = useAccounts();
  const { data: categories } = useCategories();
  const cat = useCategoryLookup();
  const tagLookup = useTagLookup();
  const { openTransaction, openTransfer } = useTransactionDialog();
  const today = todayISO();

  const [tab, setTab] = useState<Tab>('all');
  const [search, setSearch] = useState('');
  const [sheet, setSheet] = useState(false);
  const [params] = useSearchParams();
  const [account, setAccount] = useState<string | null>(params.get('conta'));
  const [status, setStatus] = useState<Status>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [openInst, setOpenInst] = useState<Transaction[] | null>(null);

  const accName = useMemo(() => new Map(accounts?.map((a) => [a.id, a.name])), [accounts]);
  const parents = useMemo(
    () => (categories ?? []).filter((c) => !c.parent_id).sort((a, b) => a.name.localeCompare(b.name)),
    [categories],
  );

  const rows = useMemo<Row[]>(() => {
    const q = search.trim().toLowerCase();
    const qNum = q.replace(/\./g, '').replace(',', '.');
    const matchText = (desc: string | null, amount: number, extra = '') =>
      !q ||
      (desc ?? '').toLowerCase().includes(q) ||
      extra.toLowerCase().includes(q) ||
      (qNum !== '' && !Number.isNaN(Number(qNum)) && amount.toFixed(2).includes(qNum));
    const matchStatus = (paid: boolean) => !status || (status === 'paid' ? paid : !paid);

    const txs: Transaction[] =
      tab === 'transfer'
        ? []
        : (transactions ?? [])
            .filter((t) => tab === 'all' || t.type === tab)
            .filter((t) => !account || t.account_id === account)
            .filter((t) => matchStatus(t.paid))
            .filter((t) => {
              if (!category) return true;
              const c = cat.get(t.category_id);
              return c?.id === category || c?.parent_id === category;
            })
            .filter((t) => {
              const c = cat.get(t.category_id);
              return matchText(t.description, t.amount, `${cat.parentOf(c)?.name ?? ''} ${c?.name ?? ''}`);
            })
    const txRows: Row[] = groupInstallments(txs);
    const trs: Row[] =
      (tab === 'all' || tab === 'transfer') && !category
        ? (transfers ?? [])
            .filter((t) => !account || t.from_account_id === account || t.to_account_id === account)
            .filter((t) => matchStatus(t.paid))
            .filter((t) => matchText(t.description, t.amount, 'transferência'))
            .map((item) => ({ kind: 'tr', item }))
        : [];
    return [...txRows, ...trs].sort(
      (a, b) => b.item.date.localeCompare(a.item.date) || b.item.created_at.localeCompare(a.item.created_at),
    );
  }, [transactions, transfers, tab, account, status, category, search, cat]);

  const groups = useMemo(() => {
    const out: { date: string; rows: Row[]; sum: number }[] = [];
    for (const r of rows) {
      let g = out[out.length - 1];
      if (!g || g.date !== r.item.date) out.push((g = { date: r.item.date, rows: [], sum: 0 }));
      g.rows.push(r);
      if (r.kind !== 'tr') g.sum += r.item.type === 'income' ? rowAmount(r) : -rowAmount(r);
    }
    return out;
  }, [rows]);

  const chips = [
    account && { label: accName.get(account) ?? 'Conta', clear: () => setAccount(null) },
    status && { label: status === 'paid' ? 'Pagas' : 'Pendentes', clear: () => setStatus(null) },
    category && { label: cat.get(category)?.name ?? 'Categoria', clear: () => setCategory(null) },
  ].filter(Boolean) as { label: string; clear: () => void }[];

  const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmt(Math.abs(v))}`;

  return (
    <div>
      <PullToRefresh />
      <MHeader title="Transações" right={<MonthStepper month={month} onChange={(d) => setMonth(shiftMonth(month, d))} />} />

      <div className="mx-4 flex gap-2">
        <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-[12px] bg-muted px-3">
          <Search className="text-muted-foreground size-4 shrink-0" />
          <input
            type="search"
            aria-label="Buscar"
            placeholder="Buscar descrição ou valor"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
        </label>
        <button
          type="button"
          aria-label="Filtros"
          onClick={() => setSheet(true)}
          className={cn(
            'flex h-10 min-w-11 items-center justify-center gap-1.5 rounded-[12px] px-3',
            chips.length ? 'bg-primary text-primary-foreground' : 'text-muted-foreground bg-muted',
          )}
        >
          <ListFilter className="size-[18px]" />
          {chips.length > 0 && <span className="text-[13px] font-semibold">{chips.length}</span>}
        </button>
      </div>

      <MTabs<Tab>
        className="mx-5 mt-2"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'all', label: 'Todas' },
          { value: 'expense', label: 'Despesas' },
          { value: 'income', label: 'Receitas' },
          { value: 'transfer', label: 'Transferências' },
        ]}
      />

      {chips.length > 0 && (
        <div className="mx-5 mt-3 flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <MChip key={c.label} active onClick={c.clear}>
              {c.label}
              <X className="size-3.5" />
            </MChip>
          ))}
        </div>
      )}

      {failed && <QueryIssue retry={() => { void tx.refetch(); void tr.refetch(); }}>Lista incompleta. Falha ao atualizar o mês.</QueryIssue>}
      {isLoading && <div className="bg-muted mx-4 mt-5 h-60 animate-pulse rounded-[22px]" />}

      {groups.map((g) => (
        <section key={g.date}>
          <MDayLabel right={g.sum !== 0 ? signed(g.sum) : undefined}>{dayHeader(g.date)}</MDayLabel>
          <MList className="mb-0">
          {g.rows.map((r) =>
            r.kind === 'inst' ? (
              <InstallmentRow
                key={`inst-${r.item.id}`}
                parts={r.parts}
                accountName={accName.get(r.item.account_id) ?? ''}
                cat={cat}
                onClick={() => setOpenInst(r.parts)}
              />
            ) : r.kind === 'tx' ? (
              <TxRow
                key={r.item.id}
                t={r.item}
                today={today}
                accountName={accName.get(r.item.account_id) ?? ''}
                tags={r.item.tagIds.map((id) => tagLookup.get(id)?.name).filter(Boolean) as string[]}
                cat={cat}
                onClick={() => openTransaction(r.item)}
              />
            ) : (
              <button
                key={r.item.id}
                type="button"
                onClick={() => openTransfer(r.item)}
                className="active:bg-muted flex min-h-[68px] w-full items-center gap-3 border-b px-3.5 py-3 text-left"
              >
                <IconBox color="#aeaeb2">
                  <ArrowLeftRight className="size-[18px]" />
                </IconBox>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-medium">{r.item.description || 'Transferência'}</p>
                  <p className="text-muted-foreground truncate text-xs">
                    Transferência · {accName.get(r.item.from_account_id)} → {accName.get(r.item.to_account_id)}
                    {!r.item.paid && <span className="text-warning"> · pendente</span>}
                  </p>
                </div>
                <p className="money text-[15px] font-medium whitespace-nowrap text-[#aeaeb2]">{fmt(r.item.amount)}</p>
              </button>
            ),
          )}
          </MList>
        </section>
      ))}

      {!failed && !isLoading && rows.length === 0 && (
        <p className="text-muted-foreground px-5 py-12 text-center text-sm">Nenhuma transação com esses filtros.</p>
      )}
      {rows.length > 0 && (
        <p className="mx-5 mt-5 text-center text-xs text-[#8e8e93]">
          {rows.length} {rows.length === 1 ? 'transação' : 'transações'} · 1 a {daysInMonth(month)} de {monthAbbr(month)}
        </p>
      )}

      {openInst && (
        <InstallmentSheet
          parts={openInst}
          accountName={accName.get(openInst[0].account_id) ?? ''}
          cat={cat}
          onClose={() => setOpenInst(null)}
          onEdit={(t) => {
            setOpenInst(null);
            openTransaction(t);
          }}
        />
      )}

      {sheet && (
        <div className="fixed inset-0 z-[60]" role="dialog" aria-modal aria-label="Filtros">
          <button type="button" aria-label="Fechar" className="absolute inset-0 bg-black/60" onClick={() => setSheet(false)} />
          <div className="bg-card absolute inset-x-0 bottom-0 max-h-[85svh] overflow-y-auto rounded-t-2xl border-t px-5 pt-2 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
            <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-[#48484a]" />
            <div className="flex items-center justify-between">
              <p className="text-base font-semibold">Filtros</p>
              <button
                type="button"
                className="text-primary h-9 text-sm"
                onClick={() => {
                  setAccount(null);
                  setStatus(null);
                  setCategory(null);
                }}
              >
                Limpar
              </button>
            </div>
            <Facet label="Conta">
              {accounts
                ?.filter((a) => !a.archived)
                .map((a) => (
                  <MChip key={a.id} active={account === a.id} className="h-9 text-sm" onClick={() => setAccount(account === a.id ? null : a.id)}>
                    {a.name}
                  </MChip>
                ))}
            </Facet>
            <Facet label="Situação">
              {(['paid', 'pending'] as const).map((s) => (
                <MChip key={s} active={status === s} className="h-9 text-sm" onClick={() => setStatus(status === s ? null : s)}>
                  {s === 'paid' ? 'Pagas' : 'Pendentes'}
                </MChip>
              ))}
            </Facet>
            <Facet label="Categoria">
              {parents.map((c) => (
                <MChip key={c.id} active={category === c.id} className="h-9 text-sm" onClick={() => setCategory(category === c.id ? null : c.id)}>
                  {c.name}
                </MChip>
              ))}
            </Facet>
            <MPrimaryButton className="mt-5 h-12" onClick={() => setSheet(false)}>
              Ver {rows.length} {rows.length === 1 ? 'transação' : 'transações'}
            </MPrimaryButton>
          </div>
        </div>
      )}
    </div>
  );
}

function Facet({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mt-3.5">
      <p className="text-muted-foreground mb-2 text-xs">{label}</p>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

export function IconBox({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span
      className="bg-muted text-foreground flex size-11 shrink-0 items-center justify-center rounded-[12px] [&_svg]:stroke-[1.7]"
      data-color={color}
    >
      {children}
    </span>
  );
}

function TxRow({
  t,
  today,
  accountName,
  tags,
  cat,
  onClick,
}: {
  t: Transaction;
  today: string;
  accountName: string;
  tags: string[];
  cat: ReturnType<typeof useCategoryLookup>;
  onClick: () => void;
}) {
  const c = cat.get(t.category_id);
  const color = cat.colorOf(c);
  const iconName = cat.iconOf(c);
  const Icon = iconName ? categoryIcons[iconName] : undefined;
  const pend = pendingText(t, today);
  const income = t.type === 'income';
  const parcel = t.installment_total && t.installment_total > 1 ? ` · parcela ${t.installment_number}/${t.installment_total}` : '';
  const tagText = tags.length ? ` · ${tags.map((n) => `#${n}`).join(' ')}` : '';
  return (
    <button type="button" onClick={onClick} className="active:bg-muted flex min-h-[68px] w-full items-center gap-3 border-b px-3.5 py-3 text-left">
      <IconBox color={color}>{Icon ? <Icon className="size-[18px]" /> : <Circle className="size-2.5" fill="currentColor" />}</IconBox>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-medium">{t.description || c?.name || 'Sem descrição'}</p>
        <p className="text-muted-foreground truncate text-xs">
          {c?.name} · {accountName}
          {parcel}
          {tagText}
          {pend && <span className={pend === 'atrasada' ? 'text-destructive' : 'text-warning'}> · {pend}</span>}
        </p>
      </div>
      <p
        className={cn(
          'money text-[15px] font-medium whitespace-nowrap',
          income ? (pend ? 'text-success/60' : 'text-success') : pend ? 'text-[#aeaeb2]' : 'text-foreground',
        )}
      >
        {income ? '+' : '−'}
        {fmt(t.amount)}
      </p>
    </button>
  );
}

/** Compra parcelada numa linha: total das parcelas do mês e um selo "3x" (ou "6/12" quando só uma parcela cai no mês) */
function InstallmentRow({
  parts,
  accountName,
  cat,
  onClick,
}: {
  parts: Transaction[];
  accountName: string;
  cat: ReturnType<typeof useCategoryLookup>;
  onClick: () => void;
}) {
  const t = parts[0];
  const total = t.installment_total ?? parts.length;
  const c = cat.get(t.category_id);
  const color = cat.colorOf(c);
  const iconName = cat.iconOf(c);
  const Icon = iconName ? categoryIcons[iconName] : undefined;
  const income = t.type === 'income';
  const sum = parts.reduce((s, p) => s + p.amount, 0);
  const whole = parts.length === total; // todas as parcelas estão no mês: mostra a compra inteira
  const badge = whole || parts.length > 1 ? `${parts.length}x` : `${t.installment_number}/${total}`;
  const detail = whole
    ? `${total}x de ${fmt(t.amount)}`
    : parts.length > 1
      ? `parcelas ${parts.map((p) => p.installment_number).join(', ')} de ${total}`
      : `parcela ${t.installment_number} de ${total}`;
  return (
    <button type="button" onClick={onClick} className="active:bg-muted flex min-h-[68px] w-full items-center gap-3 border-b px-3.5 py-3 text-left">
      <IconBox color={color}>{Icon ? <Icon className="size-[18px]" /> : <Circle className="size-2.5" fill="currentColor" />}</IconBox>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-medium">{baseDescription(t.description) || c?.name || 'Sem descrição'}</p>
        <p className="text-muted-foreground truncate text-xs">
          {c?.name} · {accountName} · {detail}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-0.5">
        <p className={cn('money text-[15px] font-medium whitespace-nowrap', income && 'text-success')}>
          {income ? '+' : '−'}
          {fmt(sum)}
        </p>
        <span className="bg-muted text-muted-foreground money flex items-center gap-1 rounded-full px-1.5 text-xs leading-[16px]">
          <Layers className="size-2.5" />
          {badge}
        </span>
      </div>
    </button>
  );
}

/** Folha com todas as parcelas da compra; tocar numa parcela abre a edição dela */
function InstallmentSheet({
  parts,
  accountName,
  cat,
  onClose,
  onEdit,
}: {
  parts: Transaction[];
  accountName: string;
  cat: ReturnType<typeof useCategoryLookup>;
  onClose: () => void;
  onEdit: (t: Transaction) => void;
}) {
  const first = parts[0];
  const total = first.installment_total ?? parts.length;
  // Uma parcela por mês (o normal): busca o parcelamento inteiro pelo grupo
  const { data: group } = useInstallments(parts.length === 1 ? first.installment_group : null);
  const list = parts.length > 1 ? parts : (group ?? parts);
  const purchase = list.length === total ? list.reduce((s, p) => s + p.amount, 0) : first.amount * total;
  const paidCount = list.filter((p) => p.paid).length;
  const c = cat.get(first.category_id);
  const today = todayISO();
  const repeatedInvoice = parts.length > 1 && new Set(parts.map((p) => p.invoice_month)).size === 1 && !!first.invoice_month;

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal aria-label="Parcelas">
      <button type="button" aria-label="Fechar" className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="bg-card absolute inset-x-0 bottom-0 flex max-h-[85svh] flex-col rounded-t-2xl border-t">
        <div className="shrink-0 px-5 pt-2">
          <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-[#48484a]" />
          <p className="truncate text-base font-semibold">{baseDescription(first.description) || c?.name}</p>
          <p className="text-muted-foreground mt-0.5 truncate text-xs">
            {c?.name} · {accountName}
          </p>
          <div className="mt-3 flex items-baseline justify-between">
            <p className="money text-2xl font-semibold">R$ {fmt(purchase)}</p>
            <p className="text-muted-foreground money text-[13px]">
              {total}x de {fmt(first.amount)}
            </p>
          </div>
          <div className="mt-2.5 flex gap-[3px]">
            {Array.from({ length: Math.min(total, 24) }, (_, i) => {
              const p = list.find((x) => x.installment_number === i + 1);
              return <span key={i} className={cn('h-1 flex-1 rounded-full', p?.paid ? 'bg-primary' : p ? 'bg-[#636366]' : 'bg-muted')} />;
            })}
          </div>
          <MNote className="mt-2">
            {paidCount} de {total} pagas
            {list.length < total && ` · ${list.length} lançadas`}
          </MNote>
          {repeatedInvoice && (
            <p className="text-warning mt-2 text-xs leading-[17px]">
              O banco mandou todas as parcelas na mesma fatura ({invoiceLabel(first.invoice_month!.slice(0, 7))}). Confira se as
              seguintes deveriam ir para as próximas faturas.
            </p>
          )}
        </div>
        <div className="mt-3 flex-1 overflow-y-auto border-t pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {list.map((p) => {
            const pend = pendingText(p, today);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onEdit(p)}
                className="active:bg-muted flex h-14 w-full items-center gap-3 border-b px-5 text-left"
              >
                <span className="money w-11 shrink-0 text-sm font-medium">
                  {p.installment_number}/{total}
                </span>
                <span className="text-muted-foreground min-w-0 flex-1 truncate text-[13px]">
                  {p.invoice_month ? `fatura ${invoiceLabel(p.invoice_month.slice(0, 7))}` : `${p.date.slice(8, 10)}/${p.date.slice(5, 7)}/${p.date.slice(2, 4)}`}
                  {pend && <span className="text-warning"> · {pend}</span>}
                </span>
                {p.paid && <Check className="text-success size-4" />}
                <span className="money text-[15px] font-medium">{fmt(p.amount)}</span>
                <ChevronRight className="size-4 text-[#636366]" />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

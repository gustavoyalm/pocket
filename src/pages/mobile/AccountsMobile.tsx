import { Link } from 'react-router-dom';
import { useState } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { Dot, MBar, MGroupLabel, MHeader, MList, fmt, fmtSigned } from '@/components/mobile/m';
import { accountTypes, type Account } from '@/lib/accounts';
import { isCard } from '@/lib/cards';
import { cn } from '@/lib/utils';

/** Botão "+ Nova" do cabeçalho das telas de cadastro */
export function NewButton({ onClick, label = 'Nova' }: { onClick: () => void; label?: string }) {
  return (
    <button type="button" onClick={onClick} className="bg-card flex h-10 items-center gap-1.5 rounded-full border px-4 text-[15px] font-medium">
      <Plus className="size-4" />
      {label}
    </button>
  );
}

export function AccountsMobile({
  accounts,
  isLoading,
  onEdit,
  onNew,
}: {
  accounts: Account[] | undefined;
  isLoading: boolean;
  onEdit: (a: Account) => void;
  onNew: () => void;
}) {
  const [showArchived, setShowArchived] = useState(false);
  const active = accounts?.filter((a) => !a.archived) ?? [];
  const archived = accounts?.filter((a) => a.archived) ?? [];
  const banks = active.filter((a) => !isCard(a));
  const cards = active.filter(isCard);
  const inBanks = banks.reduce((s, a) => s + a.balance, 0);
  const inCards = cards.reduce((s, a) => s + a.projectedBalance, 0);

  return (
    <div>
      <MHeader title="Contas" back="/mais" right={<NewButton onClick={onNew} />} />
      {isLoading ? (
        <div className="bg-muted mx-4 h-60 animate-pulse rounded-[22px]" />
      ) : (
        <>
          <div className="bg-card mx-4 mb-3 grid grid-cols-3 rounded-[22px] border px-5 py-1.5">
            <Cell label="Em contas" value={fmtSigned(inBanks)} />
            <Cell label="Cartões" value={fmtSigned(inCards)} className="border-l pl-3.5" tone={inCards < 0 ? 'text-destructive' : undefined} />
            <Cell label="Líquido" value={fmtSigned(inBanks + inCards)} className="border-l pl-3.5" />
          </div>

          {banks.length > 0 && (
            <section className="mt-6">
              <MGroupLabel right={<span className="text-muted-foreground text-xs">saldo atual</span>}>Contas</MGroupLabel>
              <MList>
              {banks.map((a) => (
                <AccountRow key={a.id} a={a} onClick={() => onEdit(a)} />
              ))}
              </MList>
            </section>
          )}

          {cards.length > 0 && (
            <section className="mt-6">
              <MGroupLabel right={<span className="text-muted-foreground text-xs">dívida total</span>}>Cartões de crédito</MGroupLabel>
              <MList>
              {cards.map((a) => (
                <AccountRow key={a.id} a={a} onClick={() => onEdit(a)} />
              ))}
              </MList>
            </section>
          )}

          {active.length === 0 && (
            <p className="text-muted-foreground px-5 py-12 text-center text-sm">
              Cadastre suas contas bancárias, cartões e carteira com o saldo atual de cada uma.
            </p>
          )}

          {archived.length > 0 && (
            <MList className="mt-6">
              <button
                type="button"
                onClick={() => setShowArchived((v) => !v)}
                className="text-muted-foreground flex h-14 w-full items-center justify-between border-t px-5 text-[15px]"
              >
                {archived.length} {archived.length === 1 ? 'conta arquivada' : 'contas arquivadas'}
                <ChevronDown className={cn('size-4 transition-transform', showArchived && 'rotate-180')} />
              </button>
              {showArchived && archived.map((a) => <AccountRow key={a.id} a={a} onClick={() => onEdit(a)} muted />)}
            </MList>
          )}
        </>
      )}
    </div>
  );
}

function AccountRow({ a, onClick, muted }: { a: Account; onClick: () => void; muted?: boolean }) {
  const card = isCard(a);
  const limit = a.credit_limit != null ? Number(a.credit_limit) : null;
  const debt = Math.max(0, -a.projectedBalance);
  const value = card ? a.projectedBalance : a.balance;
  const finals = a.card_finals?.length ? `final ${a.card_finals.join(', ')} · ` : '';
  return (
    <div>
    <button type="button" onClick={onClick} className={cn('active:bg-muted block w-full border-t px-5 py-3 text-left', muted && 'opacity-50')}>
      <div className="flex items-start gap-3">
        <Dot color={a.color} className="mt-[7px]" />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <p className="truncate text-[15px] font-medium">{a.name}</p>
            <p className={cn('money shrink-0 text-[15px] font-semibold', value < 0 && 'text-destructive')}>{fmtSigned(value)}</p>
          </div>
          <div className="text-muted-foreground flex items-baseline justify-between gap-3 text-xs">
            <span className="truncate">
              {card ? `${finals}fecha ${a.closing_day} · vence ${a.due_day}` : accountTypes[a.type].label}
            </span>
            {card
              ? limit !== null && <span className="money shrink-0">disponível {fmt(limit - debt)}</span>
              : Math.abs(a.projectedBalance - a.balance) > 0.004 && (
                  <span className="money shrink-0">previsto {fmtSigned(a.projectedBalance)}</span>
                )}
          </div>
          {card && limit ? <MBar value={debt / limit} className="mt-2.5" /> : null}
        </div>
      </div>
    </button>
    <Link className="text-primary flex min-h-11 items-center px-5 text-sm" to={'/transacoes?conta=' + a.id}>
      Ver movimentações do mês ›
    </Link>
    </div>
  );
}

function Cell({ label, value, className, tone }: { label: string; value: string; className?: string; tone?: string }) {
  return (
    <div className={cn('min-w-0 py-2.5', className)}>
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className={cn('money mt-0.5 truncate text-[17px] font-semibold', tone)}>{value}</p>
    </div>
  );
}

import type { ReactNode } from 'react';
import { useAccounts } from '@/lib/accounts';
import { formatInvoice, isCard } from '@/lib/cards';
import { useCategoryLookup } from '@/lib/categories';
import { useProjectLookup } from '@/lib/projects';
import { useTagLookup } from '@/lib/tags';
import type { Transaction } from '@/lib/transactions';
import { cn, formatMoney } from '@/lib/utils';

const longDate = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});
const fmtDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return longDate.format(new Date(y, m - 1, d)).replace(/\./g, '');
};

// Leitura da transação: abre assim por padrão; o lápis do cabeçalho passa para o formulário
export function TransactionView({ transaction: t }: { transaction: Transaction }) {
  const { data: accounts } = useAccounts();
  const categories = useCategoryLookup();
  const tags = useTagLookup();
  const projects = useProjectLookup();

  const account = accounts?.find((a) => a.id === t.account_id);
  const card = isCard(account);
  const category = categories.get(t.category_id);
  const parent = categories.parentOf(category);
  const project = t.project_id ? projects.get(t.project_id) : undefined;
  const income = t.type === 'income';

  return (
    <div className="space-y-5 text-sm">
      <div>
        <p className={cn('money text-2xl font-semibold tracking-tight', income && 'text-success')}>
          {income ? '+' : '−'} {formatMoney(t.amount)}
        </p>
        <p className="mt-1 text-base break-words">
          {t.description || <span className="text-muted-foreground">Sem descrição</span>}
        </p>
      </div>

      <dl className="grid grid-cols-[8rem_1fr] gap-x-4 gap-y-2.5">
        <Row label="Tipo">{income ? (card ? 'Estorno / crédito' : 'Receita') : 'Despesa'}</Row>
        <Row label="Data">{fmtDate(t.date)}</Row>
        <Row label={card ? 'Cartão' : 'Conta'}>{account?.name ?? '—'}</Row>
        {card && t.invoice_month && <Row label="Fatura">{formatInvoice(t.invoice_month.slice(0, 7))}</Row>}
        <Row label="Categoria">
          <span className="inline-flex items-center gap-2">
            <span className="size-2 rounded-full" style={{ backgroundColor: categories.colorOf(category) }} />
            {category ? (parent ? `${parent.name} › ${category.name}` : category.name) : '—'}
          </span>
        </Row>
        {t.installment_total && t.installment_total > 1 && (
          <Row label="Parcela">
            <span className="money">
              {t.installment_number}/{t.installment_total}
            </span>
          </Row>
        )}
        {!card && <Row label="Situação">{t.paid ? (income ? 'Recebida' : 'Paga') : 'Pendente'}</Row>}
        {project && (
          <Row label="Projeto">
            <span className="inline-flex items-center gap-2">
              <span className="size-2 rounded-full" style={{ backgroundColor: project.color ?? undefined }} />
              {project.name}
            </span>
          </Row>
        )}
        {t.tagIds.length > 0 && (
          <Row label="Tags">
            <span className="flex flex-wrap gap-1.5">
              {t.tagIds.map((id) => {
                const tag = tags.get(id);
                if (!tag) return null;
                return (
                  <span key={id} className="bg-muted inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-xs">
                    <span className="size-1.5 rounded-full" style={{ backgroundColor: tag.color ?? undefined }} />
                    {tag.name}
                  </span>
                );
              })}
            </span>
          </Row>
        )}
        {t.notes && (
          <Row label="Observações">
            <span className="whitespace-pre-wrap">{t.notes}</span>
          </Row>
        )}
      </dl>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  );
}

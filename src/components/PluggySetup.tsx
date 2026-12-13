import { useState, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { useAddPluggyItem, usePluggyItems, useRemovePluggyItem, type PluggyItem } from '@/lib/imports';
import { cn } from '@/lib/utils';
import { Button } from './ui/button';
import { Field } from './ui/form';
import { Input } from './ui/input';

const when = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const fmt = (iso: string | null) => (iso ? when.format(new Date(iso)) : '—');

/** Conexões do MeuPluggy (um item por banco) usadas pela sincronização automática. */
export function PluggySetup() {
  const { data: items, isLoading } = usePluggyItems();
  const add = useAddPluggyItem();
  const remove = useRemovePluggyItem();
  const [itemId, setItemId] = useState('');
  const [label, setLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!/^[0-9a-f-]{36}$/i.test(itemId.trim())) return setError('O Item ID é um código no formato xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx.');
    setError(null);
    try {
      await add.mutateAsync({ itemId, label });
      setItemId('');
      setLabel('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar.');
    }
  }

  return (
    <div className="space-y-5">
      <p className="text-muted-foreground text-xs leading-relaxed">
        O pocket busca as transações dos cartões direto no Pluggy, a cada 6 horas e quando você clica em{' '}
        <strong className="text-foreground">Sincronizar agora</strong>. Cadastre aqui o <strong className="text-foreground">Item ID</strong>{' '}
        de cada banco conectado no MeuPluggy (o mesmo que estava no n8n). O MeuPluggy atualiza os dados do banco
        sozinho uma vez por dia.
      </p>

      {isLoading ? (
        <div className="bg-muted/50 h-20 animate-pulse rounded-md" />
      ) : items?.length ? (
        <div className="overflow-hidden rounded-md border">
          <table className="w-full text-sm">
            <thead className="border-b text-xs [&_th]:font-semibold">
              <tr>
                <th className="px-3 py-1.5 text-left font-medium">Conexão</th>
                <th className="px-3 py-1.5 text-left font-medium">Banco atualizado</th>
                <th className="px-3 py-1.5 text-left font-medium">Última busca</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id} className="border-t align-top">
                  <td className="px-3 py-2">
                    <div className="font-medium">{i.label || 'Sem nome'}</div>
                    <div className="text-muted-foreground font-mono text-[11px]">{i.item_id}</div>
                  </td>
                  <td className="px-3 py-2 text-xs">
                    {fmt(i.bank_updated_at)}
                    {i.bank_status && <div className="text-muted-foreground">{i.bank_status}</div>}
                  </td>
                  <td className="px-3 py-2 text-xs">
                    Último sucesso {fmt(i.last_success_at)}{i.last_error && <div>Tentativa {fmt(i.last_sync_at)}</div>}
                    <SyncStatus item={i} />
                  </td>
                  <td className="pr-2 pt-1.5 text-right">
                    <button
                      type="button"
                      aria-label={confirm === i.id ? 'Confirmar remoção' : 'Remover conexão'}
                      title={confirm === i.id ? 'Clique de novo para remover' : 'Remover conexão'}
                      onClick={() => (confirm === i.id ? remove.mutate(i.id) : setConfirm(i.id))}
                      className={cn(
                        'text-muted-foreground hover:text-destructive rounded p-1',
                        confirm === i.id && 'bg-destructive/10 text-destructive',
                      )}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-muted-foreground rounded-md border border-dashed py-6 text-center text-xs">
          Nenhuma conexão cadastrada.
        </p>
      )}

      <form onSubmit={onSubmit} className="grid items-end gap-3 border-t pt-5 sm:grid-cols-[1fr_12rem_auto]">
        <Field label="Item ID" htmlFor="pg-item">
          <Input
            id="pg-item"
            className="font-mono text-xs"
            placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
            value={itemId}
            onChange={(e) => setItemId(e.target.value)}
          />
        </Field>
        <Field label="Nome" htmlFor="pg-label" optional>
          <Input id="pg-label" maxLength={60} placeholder="Ex.: Nubank" value={label} onChange={(e) => setLabel(e.target.value)} />
        </Field>
        <Button type="submit" disabled={add.isPending}>
          Adicionar
        </Button>
      </form>
      {error && <p className="text-destructive -mt-2 text-xs">{error}</p>}
    </div>
  );
}

function SyncStatus({ item }: { item: PluggyItem }) {
  if (item.last_error) return <div className="text-destructive break-words">{item.last_error}</div>;
  const r = item.last_result as { novos?: number; cartoes?: number } | null;
  if (!r) return null;
  return (
    <div className="text-muted-foreground">
      {r.cartoes ?? 0} {r.cartoes === 1 ? 'cartão' : 'cartões'} · {r.novos ?? 0} novas
    </div>
  );
}

import { useState, type FormEvent } from 'react';
import { Check, Plus } from 'lucide-react';
import { DEFAULT_TAG_COLOR, tagColors, useDeleteTag, useSaveTag, useTags, type Tag } from '@/lib/tags';
import { TagChip } from '@/components/TagChip';
import { cn } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, FormFooter } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Table, Td, Th, THead, Tr } from '@/components/ui/table';
import { useIsMobile } from '@/lib/useMediaQuery';
import { TagsMobile } from './mobile/TagsMobile';

type Editing = { tag?: Tag } | null;

const dateFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' });

export function Tags() {
  const { data: tags, isLoading, error } = useTags();
  const [editing, setEditing] = useState<Editing>(null);
  const used = tags?.filter((t) => t.uses > 0).length ?? 0;
  const maxUses = Math.max(0, ...(tags?.map((t) => t.uses) ?? []));
  const isMobile = useIsMobile();

  if (isMobile)
    return (
      <>
        <TagsMobile tags={tags} isLoading={isLoading} onNew={() => setEditing({})} onEdit={(tag) => setEditing({ tag })} />
      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.tag ? 'Editar tag' : 'Nova tag'}
      >
        {editing && <TagForm tag={editing.tag} onDone={() => setEditing(null)} />}
      </Dialog>
      </>
    );

  return (
    <div className="space-y-3">
      <PageHeader
        title="Tags"
        actions={
          <Button size="sm" onClick={() => setEditing({})}>
            <Plus />
            Nova tag
          </Button>
        }
      >
        {!!tags?.length && (
          <span className="text-muted-foreground text-xs">
            {tags.length} {tags.length === 1 ? 'tag' : 'tags'} · {used} em uso
            {tags.length > used && ` · ${tags.length - used} sem uso`}
          </span>
        )}
      </PageHeader>

      {error && <p className="text-destructive text-sm">Erro ao carregar tags: {error.message}</p>}

      {isLoading ? (
        <div className="bg-muted/50 h-40 animate-pulse rounded-lg border" />
      ) : !tags?.length ? (
        <div className="text-muted-foreground rounded-lg border border-dashed py-16 text-center text-sm">
          Nenhuma tag ainda. Digite tags ao lançar uma transação, ou crie uma aqui.
        </div>
      ) : (
        <Table>
          <THead>
            <tr>
              <Th className="w-72 min-w-48">Tag</Th>
              <Th className="hidden md:table-cell">
                <span className="sr-only">Uso</span>
              </Th>
              <Th className="w-32 min-w-32 text-right">Transações</Th>
              <Th className="hidden w-32 min-w-32 text-right sm:table-cell">Criada em</Th>
            </tr>
          </THead>
          <tbody>
            {tags.map((tag) => (
              <Tr key={tag.id} onClick={() => setEditing({ tag })} className={cn(!tag.uses && 'text-muted-foreground')}>
                <Td className="max-w-0">
                  <span className="flex items-center gap-2">
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: tag.color ?? DEFAULT_TAG_COLOR }}
                    />
                    <span className="truncate font-medium">{tag.name}</span>
                  </span>
                </Td>
                <Td className="hidden w-full md:table-cell">
                  {/* Proporção de uso em relação à tag mais usada */}
                  <div className="flex items-center" aria-hidden>
                    <div
                      className="bg-primary h-2 rounded-r-[3px] opacity-60"
                      style={{ width: maxUses ? `${(tag.uses / maxUses) * 100}%` : 0, minWidth: tag.uses ? 2 : 0 }}
                    />
                  </div>
                </Td>
                <Td className="money text-muted-foreground text-right text-xs">{tag.uses || '—'}</Td>
                <Td className="money text-muted-foreground hidden text-right text-xs sm:table-cell">
                  {dateFmt.format(new Date(tag.created_at))}
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}

      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.tag ? 'Editar tag' : 'Nova tag'}
      >
        {editing && <TagForm tag={editing.tag} onDone={() => setEditing(null)} />}
      </Dialog>
    </div>
  );
}

function TagForm({ tag, onDone }: { tag?: Tag; onDone: () => void }) {
  const [name, setName] = useState(tag?.name ?? '');
  const [color, setColor] = useState(tag?.color ?? tagColors[0]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = useSaveTag();
  const remove = useDeleteTag();
  const busy = save.isPending || remove.isPending;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await save.mutateAsync({ id: tag?.id, name, color });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar.');
    }
  }

  async function onDelete() {
    if (!tag) return;
    if (!confirmDelete) return setConfirmDelete(true);
    try {
      await remove.mutateAsync(tag.id);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível excluir.');
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <Field label="Nome" htmlFor="tag-name">
        <Input
          id="tag-name"
          required
          maxLength={40}
          autoFocus
          placeholder="Ex.: Viagem Japão"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>

      <Field label="Cor">
        <div className="flex flex-wrap gap-2">
          {tagColors.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Cor ${c}`}
              aria-pressed={color === c}
              onClick={() => setColor(c)}
              className="ring-offset-card flex size-7 items-center justify-center rounded-full transition-shadow aria-pressed:ring-2 aria-pressed:ring-current aria-pressed:ring-offset-2"
              style={{ backgroundColor: c, color: c }}
            >
              {color === c && <Check className="size-3.5 text-white" />}
            </button>
          ))}
        </div>
      </Field>

      <Field label="Prévia">
        <div>
          <TagChip tag={{ name: name.trim(), color }} />
        </div>
      </Field>

      {error && <p className="text-destructive text-sm">{error}</p>}
      {confirmDelete && tag && tag.uses > 0 && (
        <p className="text-muted-foreground text-xs">
          A tag será removida de {tag.uses} {tag.uses === 1 ? 'transação' : 'transações'} (as transações continuam
          existindo).
        </p>
      )}

      <FormFooter
        left={
          tag && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={onDelete}
              className={cn('text-destructive hover:text-destructive', confirmDelete && 'bg-destructive/10')}
            >
              {confirmDelete ? 'Confirmar exclusão' : 'Excluir'}
            </Button>
          )
        }
      >
        <Button type="button" variant="outline" onClick={onDone} className="flex-1 sm:flex-none">
          Cancelar
        </Button>
        <Button type="submit" disabled={busy} className="flex-1 sm:flex-none">
          {save.isPending ? 'Salvando…' : 'Salvar'}
        </Button>
      </FormFooter>
    </form>
  );
}

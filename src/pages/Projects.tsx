import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Plus } from 'lucide-react';
import {
  DEFAULT_PROJECT_COLOR,
  projectColors,
  useDeleteProject,
  useProjects,
  useSaveProject,
  type Project,
} from '@/lib/projects';
import { cn, formatMoney } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, FormFooter, SwitchRow, textareaClass } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Table, Td, Th, THead, Tr } from '@/components/ui/table';
import { Dot, MHeader, MList, MNote, fmt } from '@/components/mobile/m';
import { useIsMobile } from '@/lib/useMediaQuery';
import { NewButton } from './mobile/AccountsMobile';

type Editing = { project?: Project } | null;

const ddmmyy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}`;
const period = (p: Project) => (!p.first ? '—' : p.first === p.last ? ddmmyy(p.first) : `${ddmmyy(p.first)} a ${ddmmyy(p.last!)}`);

/** Projetos: agrupam transações de qualquer conta ou categoria (ex.: um casamento, uma reforma). */
export function Projects() {
  const { data: projects, isLoading, error } = useProjects();
  const [editing, setEditing] = useState<Editing>(null);
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const open = (p: Project) => navigate(`/projetos/${p.id}`);

  const dialog = (
    <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing?.project ? 'Editar projeto' : 'Novo projeto'}>
      {editing && <ProjectForm project={editing.project} onDone={() => setEditing(null)} />}
    </Dialog>
  );

  if (isMobile)
    return (
      <div>
        <MHeader title="Projetos" back="/mais" right={<NewButton label="Novo" onClick={() => setEditing({})} />} />
        <MNote className="mx-5 -mt-1">
          Agrupe transações de qualquer conta ou categoria (um casamento, uma reforma) para ver quanto cada projeto custou.
        </MNote>
        <div className="text-muted-foreground flex justify-between px-9 pt-4 pb-1.5 text-xs">
          <span>Projeto</span>
          <span>gasto</span>
        </div>
        {isLoading && <div className="bg-card mx-4 h-40 animate-pulse rounded-[20px]" />}
        {!isLoading && !projects?.length && (
          <MNote className="px-5 py-10 text-center text-sm">Nenhum projeto ainda. Toque em Novo para criar o primeiro.</MNote>
        )}
        {!!projects?.length && (
        <MList>
        {projects.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => open(p)}
            className={cn('active:bg-muted block w-full border-t px-5 py-3 text-left', p.archived && 'opacity-60')}
          >
            <div className="flex items-baseline gap-3">
              <Dot color={p.color ?? DEFAULT_PROJECT_COLOR} className="translate-y-[-2px]" />
              <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{p.name}</span>
              <span className="money text-right text-[15px] font-semibold">{p.count ? fmt(p.expense) : '—'}</span>
            </div>
            <p className="text-muted-foreground mt-0.5 truncate pl-5 text-xs">
              {[
                p.archived && 'arquivado',
                `${p.count} ${p.count === 1 ? 'transação' : 'transações'}`,
                p.first && period(p),
                p.income > 0 && `${fmt(p.income)} de receitas`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </button>
        ))}
        </MList>
        )}
        {dialog}
      </div>
    );

  const active = projects?.filter((p) => !p.archived).length ?? 0;

  return (
    <div className="space-y-3">
      <PageHeader
        title="Projetos"
        actions={
          <Button size="sm" onClick={() => setEditing({})}>
            <Plus />
            Novo projeto
          </Button>
        }
      >
        {!!projects?.length && (
          <span className="text-muted-foreground text-xs">
            {projects.length} {projects.length === 1 ? 'projeto' : 'projetos'} · {active} {active === 1 ? 'ativo' : 'ativos'}
          </span>
        )}
      </PageHeader>

      {error && <p className="text-destructive text-sm">Erro ao carregar projetos: {error.message}</p>}

      {isLoading ? (
        <div className="bg-muted/50 h-40 animate-pulse rounded-lg border" />
      ) : !projects?.length ? (
        <div className="text-muted-foreground rounded-lg border border-dashed py-16 text-center text-sm">
          Nenhum projeto ainda. Crie um e escolha-o ao lançar ou editar uma transação.
        </div>
      ) : (
        <Table>
          <THead>
            <tr>
              <Th className="w-72 min-w-48">Projeto</Th>
              <Th className="hidden md:table-cell">Descrição</Th>
              <Th className="w-44 min-w-44">Período</Th>
              <Th className="w-28 min-w-28 text-right">Transações</Th>
              <Th className="w-32 min-w-32 text-right">Receitas</Th>
              <Th className="w-32 min-w-32 text-right">Despesas</Th>
            </tr>
          </THead>
          <tbody>
            {projects.map((p) => (
              <Tr key={p.id} onClick={() => open(p)} className={cn(p.archived && 'text-muted-foreground')}>
                <Td className="max-w-0">
                  <span className="flex items-center gap-2">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: p.color ?? DEFAULT_PROJECT_COLOR }} />
                    <span className="truncate font-medium">{p.name}</span>
                    {p.archived && <span className="text-muted-foreground text-xs">arquivado</span>}
                  </span>
                </Td>
                <Td className="text-muted-foreground hidden max-w-0 truncate text-xs md:table-cell">{p.description}</Td>
                <Td className="money text-muted-foreground text-xs">{period(p)}</Td>
                <Td className="money text-muted-foreground text-right text-xs">{p.count || '—'}</Td>
                <Td className="money text-right">{p.income ? formatMoney(p.income) : '—'}</Td>
                <Td className="money text-right font-medium">{p.expense ? formatMoney(p.expense) : '—'}</Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
      {dialog}
    </div>
  );
}

export function ProjectForm({
  project,
  onDone,
  onDeleted,
}: {
  project?: Project;
  onDone: () => void;
  /** Depois de excluir (padrão: onDone) */
  onDeleted?: () => void;
}) {
  const [name, setName] = useState(project?.name ?? '');
  const [description, setDescription] = useState(project?.description ?? '');
  const [color, setColor] = useState(project?.color ?? projectColors[0]);
  const [archived, setArchived] = useState(project?.archived ?? false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = useSaveProject();
  const remove = useDeleteProject();
  const busy = save.isPending || remove.isPending;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await save.mutateAsync({ id: project?.id, name, description: description.trim() || null, color, archived });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar.');
    }
  }

  async function onDelete() {
    if (!project) return;
    if (!confirmDelete) return setConfirmDelete(true);
    try {
      await remove.mutateAsync(project.id);
      (onDeleted ?? onDone)();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível excluir.');
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <Field label="Nome" htmlFor="project-name">
        <Input
          id="project-name"
          required
          maxLength={60}
          autoFocus
          placeholder="Ex.: Casamento, Reforma da casa"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>

      <Field label="Descrição" htmlFor="project-desc" optional>
        <textarea
          id="project-desc"
          rows={2}
          maxLength={300}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className={textareaClass}
        />
      </Field>

      <Field label="Cor">
        <div className="flex flex-wrap gap-2">
          {projectColors.map((c) => (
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

      {project && (
        <SwitchRow
          checked={archived}
          onChange={setArchived}
          label="Arquivado"
          description="Some da lista ao lançar transações; as transações continuam no projeto."
        />
      )}

      {error && <p className="text-destructive text-sm">{error}</p>}
      {confirmDelete && project && project.count > 0 && (
        <p className="text-muted-foreground text-xs">
          {project.count} {project.count === 1 ? 'transação sai' : 'transações saem'} do projeto (as transações continuam
          existindo).
        </p>
      )}

      <FormFooter
        left={
          project && (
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

import { useSearchParams } from 'react-router-dom';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, FlaskConical, Plus } from 'lucide-react';
import { Dot, MHeader, MList, MNote, MSkeleton } from '@/components/mobile/m';
import { CategoryPicker } from '@/components/mobile/TransactionSheet';
import { useCategories, useCategoryLookup, useCategoryUsage, type Category } from '@/lib/categories';
import {
  normalizeRuleText,
  opLabel,
  pickRule,
  ruleMatches,
  useCategoryRules,
  useDeleteCategoryRule,
  useRecentImportTexts,
  useSaveCategoryRule,
  type CategoryRule,
  type RuleOp,
} from '@/lib/categoryRules';
import { useIsMobile } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';

type Draft = { id?: string; op: RuleOp; pattern: string; category_id: string };

/** Parâmetros: regras que sugerem a categoria das compras importadas (só sugerem; quem aprova é você). */
export function Parameters() {
  const isMobile = useIsMobile();
  const { data: rules } = useCategoryRules();
  const cat = useCategoryLookup();
  const [test, setTest] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);

  const [params] = useSearchParams();
  const opened = useRef<string | null>(null);
  useEffect(() => {
    const rule = rules?.find(r => r.id === params.get('regra'));
    if (rule && opened.current !== rule.id) {
      opened.current = rule.id;
      setDraft({ id: rule.id, op: rule.op, pattern: rule.pattern, category_id: rule.category_id });
    }
  }, [params, rules]);

  const tested = rules && test.trim() ? pickRule(rules, test) : undefined;
  const label = (id: string) => {
    const c = cat.get(id);
    const p = cat.parentOf(c);
    return { name: c?.name ?? '—', parent: p?.name, color: cat.colorOf(c) };
  };

  return (
    <div className={cn(!isMobile && 'mx-auto max-w-2xl rounded-lg border py-4')}>
      <MHeader
        title="Parâmetros"
        back={isMobile ? '/mais' : undefined}
        right={
          <button
            type="button"
            onClick={() => setDraft({ op: 'contains', pattern: test.trim().toUpperCase(), category_id: '' })}
            className="border-input flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium"
          >
            <Plus className="size-[15px]" strokeWidth={2.2} />
            Regra
          </button>
        }
      />
      <MNote className="mx-5 -mt-1">
        Regras que sugerem a categoria das compras importadas. Elas só preenchem a sugestão: você continua aprovando em
        Importações.
      </MNote>

      <div className="mx-4 mt-4">
        <label className="flex h-[42px] items-center gap-2 rounded-[12px] bg-muted px-3">
          <FlaskConical className="size-4 shrink-0 text-[#8e8e93]" />
          <input
            type="text"
            aria-label="Testar um texto do banco"
            placeholder="Testar: cole um texto do banco"
            value={test}
            onChange={(e) => setTest(e.target.value)}
            className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
        </label>
        {test.trim() && rules && (
          <p className={cn('mx-5 mt-2 text-xs', tested ? 'text-success' : 'text-warning')}>
            {tested
              ? `Sugere ${label(tested.category_id).name} — regra "${opLabel[tested.op]} ${tested.pattern}"`
              : 'Nenhuma regra sugere categoria para esse texto.'}
          </p>
        )}
      </div>

      <div className="text-muted-foreground flex justify-between px-5 pt-4 pb-2 text-xs">
        <span>{rules ? `${rules.length} ${rules.length === 1 ? 'regra' : 'regras'}` : ''}</span>
        <span>aceitas / sugeridas · 90 dias</span>
      </div>
      {!rules && <MSkeleton className="mx-4 h-40 rounded-[22px]" />}
      {rules?.length === 0 && (
        <MList>
        <p className="text-muted-foreground px-5 py-8 text-center text-sm">
          Nenhuma regra ainda. Toque em <span className="text-foreground font-medium">+ Regra</span> para criar a primeira.
        </p>
        </MList>
      )}
      {!!rules?.length && (
      <MList>
      {rules.map((r) => {
        const l = label(r.category_id);
        const weak = r.suggested >= 4 && r.accepted / r.suggested < 0.6;
        return (
          <button
            key={r.id}
            type="button"
            onClick={() => setDraft({ id: r.id, op: r.op, pattern: r.pattern, category_id: r.category_id })}
            className="active:bg-muted block w-full border-t px-5 py-3 text-left"
          >
            <span className="text-muted-foreground block text-sm leading-[22px]">
              Se o texto <span className="text-foreground font-medium">{opLabel[r.op]}</span> <Code>{r.pattern}</Code>
            </span>
            <span className="mt-1 flex items-center gap-2">
              <span className="text-muted-foreground text-sm">sugerir</span>
              <Dot color={l.color} />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">
                {l.name}
                {l.parent && <span className="text-muted-foreground font-normal"> · {l.parent}</span>}
              </span>
              <span className={cn('money text-xs', weak ? 'text-warning' : 'text-muted-foreground')}>
                {r.accepted} / {r.suggested}
              </span>
            </span>
            {weak && (
              <span className="text-warning mt-1.5 block text-xs">
                Recusada com frequência: o texto pode ser genérico demais.
              </span>
            )}
          </button>
        );
      })}
      </MList>
      )}
      <p className="mx-5 text-xs leading-[17px] text-[#8e8e93]">
        Se mais de uma regra servir, vale a mais específica: "é igual a" antes de "contém", e textos mais longos antes dos
        curtos.
      </p>

      {draft && rules && <RuleSheet draft={draft} setDraft={setDraft} rules={rules} onClose={() => setDraft(null)} />}
    </div>
  );
}

function Code({ children }: { children: React.ReactNode }) {
  return (
    <span className="bg-muted text-foreground rounded-[5px] px-1.5 py-px font-mono text-[13px]">{children}</span>
  );
}

const chip = (on: boolean) =>
  cn(
    'flex h-[34px] items-center gap-1.5 rounded-lg border px-2.5 text-[13px]',
    on ? 'border-primary bg-primary/15 text-primary font-medium' : 'border-input text-foreground/80',
  );

/** Folha "Nova regra / Editar regra": monta a frase SE … ENTÃO SUGERIR … e mostra o que ela pegaria. */
function RuleSheet({
  draft,
  setDraft,
  rules,
  onClose,
}: {
  draft: Draft;
  setDraft: (d: Draft) => void;
  rules: CategoryRule[];
  onClose: () => void;
}) {
  const { data: categories } = useCategories();
  const { data: usage } = useCategoryUsage();
  const { data: recent } = useRecentImportTexts();
  const cat = useCategoryLookup();
  const save = useSaveCategoryRule();
  const remove = useDeleteCategoryRule();
  const [picking, setPicking] = useState(false);
  const editing = !!draft.id;

  // Atalhos: as subcategorias de despesa mais usadas (e a escolhida, se não estiver entre elas)
  const shortcuts = useMemo(() => {
    const subs = (categories ?? []).filter((c) => c.type === 'expense' && c.parent_id && !c.archived);
    const top = [...subs].sort((a, b) => (usage?.get(b.id) ?? 0) - (usage?.get(a.id) ?? 0)).slice(0, 8);
    const chosen = subs.find((c) => c.id === draft.category_id) ?? (categories ?? []).find((c) => c.id === draft.category_id);
    return chosen && !top.some((c) => c.id === chosen.id) ? [chosen, ...top.slice(0, 7)] : top;
  }, [categories, usage, draft.category_id]);

  const pattern = normalizeRuleText(draft.pattern);
  const others = rules.filter((r) => r.id !== draft.id);
  const preview = useMemo(() => {
    const list = (recent ?? []).map((t) => {
      const hit = pattern.length > 0 && ruleMatches({ op: draft.op, pattern }, t.text);
      return { ...t, hit, current: pickRule(others, t.text) };
    });
    // Primeiro o que a regra pegaria; depois o resto (para conferir que não pega demais)
    return [...list.filter((p) => p.hit), ...list.filter((p) => !p.hit)];
  }, [recent, pattern, draft.op, others]);
  const hits = preview.filter((p) => p.hit);
  const shown = preview.slice(0, Math.max(6, Math.min(hits.length, 12)));

  const valid = pattern.length >= 3 && !!draft.category_id;
  const duplicate = others.find((r) => r.op === draft.op && r.pattern === pattern);
  const chosenName = (c: Category) => c.name;

  const submit = () => {
    if (!valid || duplicate) return;
    save.mutate({ id: draft.id, op: draft.op, pattern, category_id: draft.category_id }, { onSuccess: onClose });
  };

  return (
    <div className="fixed inset-0 z-[75]" role="dialog" aria-modal aria-label={editing ? 'Editar regra' : 'Nova regra'}>
      <button type="button" aria-label="Fechar" className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="bg-card absolute inset-x-0 bottom-0 mx-auto max-h-[94svh] max-w-xl overflow-y-auto rounded-t-2xl border-t px-5 pt-2 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-[#48484a]" />
        <p className="text-base font-semibold">{editing ? 'Editar regra' : 'Nova regra'}</p>

        <div className="bg-background mt-3.5 rounded-xl border p-3.5">
          <p className="text-muted-foreground text-xs">SE</p>
          <p className="text-muted-foreground mt-1.5 text-[15px]">o texto do banco</p>
          <div role="radiogroup" aria-label="Condição" className="mt-2 flex gap-1.5">
            {(Object.keys(opLabel) as RuleOp[]).map((op) => (
              <button
                key={op}
                type="button"
                role="radio"
                aria-checked={draft.op === op}
                onClick={() => setDraft({ ...draft, op })}
                className={cn(chip(draft.op === op), 'h-9 px-3.5 text-sm font-medium')}
              >
                {opLabel[op]}
              </button>
            ))}
          </div>
          <label className="mt-2 flex h-11 items-center rounded-lg border border-primary/40 bg-primary/10 px-3">
            <input
              type="text"
              aria-label="Texto"
              autoFocus={!editing}
              value={draft.pattern}
              onChange={(e) => setDraft({ ...draft, pattern: e.target.value.toUpperCase() })}
              placeholder="ex.: IFOOD"
              className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent font-mono text-[15px] uppercase outline-none"
            />
          </label>

          <p className="text-muted-foreground mt-3.5 text-xs">ENTÃO SUGERIR</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {shortcuts.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setDraft({ ...draft, category_id: c.id })}
                className={chip(draft.category_id === c.id)}
              >
                <Dot color={cat.colorOf(c)} />
                {chosenName(c)}
              </button>
            ))}
            <button type="button" onClick={() => setPicking(true)} className={cn(chip(false), 'text-primary')}>
              Outra…
            </button>
          </div>
          {draft.category_id && (
            <p className="text-muted-foreground mt-2 text-xs">
              {cat.parentOf(cat.get(draft.category_id))?.name} › {cat.get(draft.category_id)?.name}
            </p>
          )}
        </div>

        <div className="mt-4">
          <div className="text-muted-foreground flex justify-between text-xs">
            <span>Importações dos últimos 90 dias</span>
            <span className={cn('font-semibold', hits.length ? 'text-success' : 'text-muted-foreground')}>
              {hits.length} {hits.length === 1 ? 'pegaria' : 'pegariam'}
            </span>
          </div>
          {!recent && <MSkeleton className="mt-2 h-24" />}
          {recent?.length === 0 && <MNote className="py-3">Nenhuma importação nos últimos 90 dias.</MNote>}
          {shown.map((p) => (
            <div
              key={p.text}
              className={cn('flex min-h-9 items-center gap-2.5 border-t', p.hit ? 'text-foreground' : 'text-[#8e8e93]')}
            >
              <span
                className={cn(
                  'flex size-4 shrink-0 items-center justify-center rounded',
                  p.hit ? 'bg-success' : 'border-[1.5px] border-[#48484a]',
                )}
              >
                {p.hit && <Check className="text-background size-[11px]" strokeWidth={3.4} />}
              </span>
              <span className="min-w-0 flex-1 truncate font-mono text-xs">
                {p.text}
                {p.count > 1 && <span className="text-muted-foreground"> ×{p.count}</span>}
              </span>
              <span className="text-muted-foreground shrink-0 text-xs">
                {p.hit
                  ? `→ ${cat.get(draft.category_id)?.name ?? '?'}`
                  : p.current
                    ? cat.get(p.current.category_id)?.name
                    : 'sem regra'}
              </span>
            </div>
          ))}
          {hits.length > shown.filter((p) => p.hit).length && (
            <MNote className="mt-1">e mais {hits.length - shown.filter((p) => p.hit).length}</MNote>
          )}
        </div>

        {duplicate && <p className="text-warning mt-3 text-xs">Já existe uma regra igual a esta.</p>}
        {(save.error || remove.error) && (
          <p className="text-destructive mt-3 text-xs">Não foi possível salvar. Tente de novo.</p>
        )}

        <div className="mt-[18px] flex gap-2">
          {editing && (
            <button
              type="button"
              disabled={remove.isPending}
              onClick={() => remove.mutate(draft.id!, { onSuccess: onClose })}
              className="border-input text-destructive h-12 rounded-[10px] border px-4 text-[15px] disabled:opacity-50"
            >
              Excluir
            </button>
          )}
          <button
            type="button"
            onClick={submit}
            disabled={!valid || !!duplicate || save.isPending}
            className={cn(
              'h-12 flex-1 rounded-[10px] text-[15px] font-semibold',
              valid && !duplicate ? 'bg-foreground text-background' : 'bg-muted text-[#8e8e93]',
            )}
          >
            {pattern.length < 3
              ? 'Digite pelo menos 3 letras'
              : !draft.category_id
                ? 'Escolha a categoria'
                : editing
                  ? 'Salvar regra'
                  : 'Criar regra'}
          </button>
        </div>
      </div>

      {picking && (
        <CategoryPicker
          type="expense"
          value={draft.category_id}
          onPick={(id) => {
            setDraft({ ...draft, category_id: id });
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  );
}

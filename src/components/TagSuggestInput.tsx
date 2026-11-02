import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { DEFAULT_TAG_COLOR, normalizeTag, useTags, type Tag } from '@/lib/tags';
import { cn } from '@/lib/utils';

type Props = {
  /** Texto com as tags separadas por vírgula ("viagem, reembolsável") */
  value: string;
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
};

// Ignora acentos e maiúsculas ("reembolsavel" encontra "Reembolsável")
const fold = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * Troca cada tag digitada pela grafia de uma tag já existente, quando forem a mesma
 * ignorando acentos e maiúsculas — assim "Viagem" e "viagem" não viram duas tags.
 */
export function canonicalTags(names: string[], tags: Tag[] | undefined) {
  const byFold = new Map(tags?.map((t) => [fold(t.name), t.name]));
  const out: string[] = [];
  for (const raw of names) {
    const name = normalizeTag(raw);
    if (!name) continue;
    const tag = byFold.get(fold(name)) ?? name;
    if (!out.some((t) => fold(t) === fold(tag))) out.push(tag);
  }
  return out;
}

/** Campo de tags separado por vírgula, com sugestões das tags existentes para o trecho sendo digitado. */
export function TagSuggestInput({ value, onChange, className, placeholder = 'tags' }: Props) {
  const { data: tags } = useTags();
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);

  const parts = value.split(',');
  const current = fold(parts[parts.length - 1]);
  const chosen = new Set(parts.slice(0, -1).map(fold).filter(Boolean));

  const matches = useMemo(() => {
    const list = (tags ?? []).filter((t) => !chosen.has(fold(t.name)) && fold(t.name).includes(current));
    // Começa com o texto digitado primeiro; depois as mais usadas
    return list
      .sort((a, b) => {
        const sa = fold(a.name).startsWith(current) ? 0 : 1;
        const sb = fold(b.name).startsWith(current) ? 0 : 1;
        return sa - sb || b.uses - a.uses;
      })
      .slice(0, 8);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tags, value]);
  const exact = matches.some((t) => fold(t.name) === current);
  const show = open && matches.length > 0 && !(exact && matches.length === 1);

  function pick(tag: Tag) {
    const before = parts.slice(0, -1).map((p) => p.trim()).filter(Boolean);
    onChange([...before, tag.name].join(', ') + ', ');
    setHighlight(0);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!show) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const delta = e.key === 'ArrowDown' ? 1 : -1;
      setHighlight((h) => (h + delta + matches.length) % matches.length);
    } else if ((e.key === 'Enter' || e.key === 'Tab') && current) {
      // Com algo digitado, Enter/Tab escolhem a sugestão (o Enter não salva a linha nesse momento)
      e.preventDefault();
      e.stopPropagation();
      pick(matches[highlight]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        role="combobox"
        aria-label="Tags"
        aria-expanded={show}
        aria-autocomplete="list"
        autoComplete="off"
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setHighlight(0);
          setRect(e.target.getBoundingClientRect());
        }}
        onFocus={(e) => {
          setOpen(true);
          setRect(e.target.getBoundingClientRect());
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        className={className}
      />
      {show &&
        rect &&
        createPortal(
          <ul
            role="listbox"
            style={{ position: 'fixed', top: rect.bottom + 4, left: rect.left, minWidth: Math.max(rect.width, 200) }}
            className="bg-card z-50 max-h-64 overflow-y-auto rounded-md border py-1 text-sm shadow-lg"
          >
            {matches.map((t, i) => {
              return (
                <li
                  key={t.id}
                  role="option"
                  aria-selected={i === highlight}
                  onMouseDown={(e) => {
                    e.preventDefault(); // não tira o foco do campo
                    pick(t);
                  }}
                  onMouseEnter={() => setHighlight(i)}
                  className={cn(
                    'flex cursor-pointer items-center gap-2 px-3 py-1 whitespace-nowrap',
                    i === highlight && 'bg-accent',
                  )}
                >
                  <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: t.color ?? DEFAULT_TAG_COLOR }} />
                  <span>{t.name}</span>
                  <span className="text-muted-foreground money ml-auto pl-3 text-xs">{t.uses}</span>
                </li>
              );
            })}
          </ul>,
          document.body,
        )}
    </>
  );
}

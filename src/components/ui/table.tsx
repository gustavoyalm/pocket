import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type PointerEvent as ReactPointerEvent,
  type TdHTMLAttributes,
  type ThHTMLAttributes,
} from 'react';
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { cn } from '@/lib/utils';

// Colunas redimensionáveis: larguras (px) por coluna, salvas por tabela no localStorage
type ColumnWidths = {
  widths: Record<string, number>;
  setWidth: (col: string, width: number | null) => void;
};

const ColumnWidthsContext = createContext<ColumnWidths | null>(null);

/** Espaço mínimo que a coluna flexível guarda ao alargar outra (evita rolagem horizontal) */
const FLEX_MIN = 160;

const storageKey = (id: string) => `pocket:col-widths:${id}`;

function readWidths(id: string): Record<string, number> {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(id)) ?? '{}');
    return saved && typeof saved === 'object' ? saved : {};
  } catch {
    return {};
  }
}

function useColumnWidths(id: string): ColumnWidths {
  const [widths, setWidths] = useState(() => readWidths(id));
  useEffect(() => {
    try {
      if (Object.keys(widths).length) localStorage.setItem(storageKey(id), JSON.stringify(widths));
      else localStorage.removeItem(storageKey(id));
    } catch {
      // sem localStorage: as larguras valem só até recarregar
    }
  }, [id, widths]);
  const setWidth = (col: string, width: number | null) =>
    setWidths((w) => {
      const { [col]: _, ...rest } = w;
      return width === null ? rest : { ...rest, [col]: width };
    });
  return { widths, setWidth };
}

type TableProps = HTMLAttributes<HTMLTableElement> & {
  /** Liga o redimensionamento das colunas (as que têm `col` no Th); identifica a tabela no localStorage */
  resizeId?: string;
};

// Tabela analítica: grade fina (linhas e colunas), cabeçalho em caixa alta sobre faixa neutra
export function Table({ resizeId, ...props }: TableProps) {
  if (resizeId) return <ResizableTable resizeId={resizeId} {...props} />;
  return <PlainTable {...props} />;
}

function ResizableTable({ resizeId, ...props }: TableProps & { resizeId: string }) {
  const columns = useColumnWidths(resizeId);
  return (
    <ColumnWidthsContext.Provider value={columns}>
      <PlainTable {...props} />
    </ColumnWidthsContext.Provider>
  );
}

function PlainTable({ className, ...props }: HTMLAttributes<HTMLTableElement>) {
  return (
    <div className="bg-card overflow-x-auto rounded-lg border">
      <table
        className={cn(
          'w-full border-collapse text-[13px]',
          // Grade analítica: linhas firmes, divisórias de coluna mais leves
          '[&_td:not(:last-child)]:border-border/60 [&_td:not(:last-child)]:border-r',
          '[&_th:not(:last-child)]:border-border/60 [&_th:not(:last-child)]:border-r',
          '[&_tbody_tr:hover]:bg-muted/50 [&_tbody_tr]:transition-colors',
          className,
        )}
        {...props}
      />
    </div>
  );
}

export function THead(props: HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className="bg-muted sticky top-0 z-10" {...props} />;
}

type ThProps = ThHTMLAttributes<HTMLTableCellElement> & {
  /** Chave da coluna: com `resizeId` na Table, ganha a alça de arrastar (duplo clique volta ao padrão) */
  col?: string;
  /** Largura mínima ao redimensionar, em px */
  minWidth?: number;
  /** Coluna que fica com o resto da largura (ex.: Descrição); as alças ficam do lado dela */
  flex?: boolean;
  /** Ordenação: com `onSort`, o título vira um botão; `sorted` é o sentido atual (null = não ordenada por ela) */
  sorted?: 'asc' | 'desc' | null;
  onSort?: () => void;
};

export function Th({ className, style, col, minWidth = 48, flex, sorted, onSort, children, ...props }: ThProps) {
  const columns = useContext(ColumnWidthsContext);
  const ref = useRef<HTMLTableCellElement>(null);
  // Colunas depois da flexível são arrastadas pela borda esquerda, para a borda seguir o cursor
  const [edge, setEdge] = useState<'left' | 'right'>('right');
  const resizable = !!columns && !!col;
  const width = resizable ? columns.widths[col] : undefined;

  useLayoutEffect(() => {
    const th = ref.current;
    if (!resizable || !th) return;
    const flexTh = th.parentElement?.querySelector('[data-col-flex]');
    setEdge(flexTh && flexTh.compareDocumentPosition(th) & Node.DOCUMENT_POSITION_FOLLOWING ? 'left' : 'right');
  }, [resizable]);

  const startResize = (e: ReactPointerEvent<HTMLSpanElement>) => {
    const th = ref.current;
    if (e.button !== 0 || !th || !columns || !col) return;
    e.preventDefault();
    e.stopPropagation();
    const start = th.getBoundingClientRect().width;
    const flexTh = th.parentElement?.querySelector('[data-col-flex]');
    const slack = flexTh ? Math.max(0, flexTh.getBoundingClientRect().width - FLEX_MIN) : Infinity;
    const max = Math.max(start, start + slack);
    const dir = edge === 'left' ? -1 : 1;
    const x0 = e.clientX;
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const root = document.documentElement.style;
    root.cursor = 'col-resize';
    root.userSelect = 'none';

    const move = (ev: PointerEvent) =>
      columns.setWidth(col, Math.round(Math.min(max, Math.max(minWidth, start + dir * (ev.clientX - x0)))));
    const end = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      root.cursor = '';
      root.userSelect = '';
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  };

  return (
    <th
      ref={ref}
      data-col-flex={flex || undefined}
      className={cn(
        'text-muted-foreground h-8 border-b px-2.5 text-left text-[11px] font-medium tracking-[0.04em] whitespace-nowrap uppercase',
        resizable && 'relative',
        className,
      )}
      // A largura arrastada vence as classes w-*/min-w-* (o min-w é o que segura a coluna contra a flexível w-full)
      style={width ? { ...style, width, minWidth: width } : style}
      aria-sort={onSort ? (sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : 'none') : undefined}
      {...props}
    >
      {onSort ? (
        <button
          type="button"
          onClick={onSort}
          className={cn(
            'group/sort hover:text-foreground inline-flex max-w-full items-center gap-1 font-medium uppercase',
            // Coluna alinhada à direita: a seta fica antes do título, para o título continuar alinhado
            className?.includes('text-right') && 'flex-row-reverse',
            sorted && 'text-foreground',
          )}
        >
          <span className="truncate">{children}</span>
          {sorted === 'asc' ? (
            <ArrowUp className="text-primary size-3 shrink-0" />
          ) : sorted === 'desc' ? (
            <ArrowDown className="text-primary size-3 shrink-0" />
          ) : (
            <ChevronsUpDown className="text-muted-foreground size-3 shrink-0 opacity-0 transition-opacity group-hover/sort:opacity-100" />
          )}
        </button>
      ) : (
        children
      )}
      {resizable && (
        <span
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionar coluna"
          title="Arraste para redimensionar · duplo clique volta ao padrão"
          onPointerDown={startResize}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => {
            e.stopPropagation();
            columns.setWidth(col, null);
          }}
          className={cn(
            'hover:bg-primary/50 active:bg-primary absolute inset-y-0 z-10 w-1.5 cursor-col-resize touch-none select-none',
            edge === 'left' ? '-left-[3px]' : '-right-[3px]',
          )}
        />
      )}
    </th>
  );
}

export function Tr({ className, onClick, ...props }: HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr
      onClick={onClick}
      className={cn('border-b last:border-b-0', onClick && 'cursor-pointer', className)}
      {...props}
    />
  );
}

export function Td({ className, ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn('h-8 px-2.5 whitespace-nowrap', className)} {...props} />;
}

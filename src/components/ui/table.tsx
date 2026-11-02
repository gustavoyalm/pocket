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

// Tabela analítica: grade fina (linhas e colunas), cabeçalho em negrito, sem fundos tingidos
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
    <div className="bg-card overflow-x-auto rounded-md border">
      <table
        className={cn(
          'w-full border-collapse text-[13px]',
          '[&_td:not(:last-child)]:border-r [&_th:not(:last-child)]:border-r',
          className,
        )}
        {...props}
      />
    </div>
  );
}

export function THead(props: HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className="bg-card sticky top-0 z-10" {...props} />;
}

type ThProps = ThHTMLAttributes<HTMLTableCellElement> & {
  /** Chave da coluna: com `resizeId` na Table, ganha a alça de arrastar (duplo clique volta ao padrão) */
  col?: string;
  /** Largura mínima ao redimensionar, em px */
  minWidth?: number;
  /** Coluna que fica com o resto da largura (ex.: Descrição); as alças ficam do lado dela */
  flex?: boolean;
};

export function Th({ className, style, col, minWidth = 48, flex, children, ...props }: ThProps) {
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
        'text-foreground h-8 border-b px-2.5 text-left text-xs font-semibold whitespace-nowrap',
        resizable && 'relative',
        className,
      )}
      // A largura arrastada vence as classes w-*/min-w-* (o min-w é o que segura a coluna contra a flexível w-full)
      style={width ? { ...style, width, minWidth: width } : style}
      {...props}
    >
      {children}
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
      className={cn('border-b last:border-b-0', onClick && 'hover:bg-muted/60 cursor-pointer', className)}
      {...props}
    />
  );
}

export function Td({ className, ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn('h-8 px-2.5 whitespace-nowrap', className)} {...props} />;
}

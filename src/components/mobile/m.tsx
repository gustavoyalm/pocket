import type { ComponentProps, ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

/*
 * Peças do visual mobile (redesenho de nov/2026, pasta design/novo): seções de largura total
 * separadas por linhas finas, títulos grandes, listas de linhas com 48px e números sem "R$".
 */

const num = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 1.234,56 — sem "R$" (o celular mostra só o número; R$ fica para o destaque principal). */
export function fmt(v: number) {
  return num.format(v);
}

/** −1.234,56 com o sinal de menos tipográfico */
export function fmtSigned(v: number, plus = false) {
  return `${v < 0 ? '−' : plus && v > 0 ? '+' : ''}${num.format(Math.abs(v))}`;
}

/** 7,4 mil · 962 */
export function fmtShort(v: number) {
  const a = Math.abs(v);
  if (a >= 1000) return `${(v / 1000).toFixed(1).replace('.', ',')} mil`;
  return String(Math.round(v));
}

/** 1,5k */
export function fmtK(v: number) {
  const a = Math.abs(v);
  if (a >= 1000) return `${(v / 1000).toFixed(1).replace('.', ',')}k`;
  return String(Math.round(v));
}

const monthShort = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
/** "2026-11" → "nov" */
export const monthAbbr = (month: string) => monthShort[Number(month.slice(5, 7)) - 1];
/** "2026-11" → "nov 2026" */
export const monthLabel = (month: string) => `${monthAbbr(month)} ${month.slice(0, 4)}`;
/** "2026-12" → "dez/26" */
export const invoiceLabel = (month: string) => `${monthAbbr(month)}/${month.slice(2, 4)}`;

/** Cabeçalho da tela: título grande, voltar (telas de "Mais") e um espaço à direita (ex.: mês). */
export function MHeader({
  title,
  back,
  right,
  className,
}: {
  title: ReactNode;
  back?: string | true;
  right?: ReactNode;
  className?: string;
}) {
  const navigate = useNavigate();
  return (
    <header className={cn('flex min-h-11 items-center', back ? 'gap-1 pr-3 pl-1.5' : 'pr-2 pl-5', className)}>
      {back &&
        (typeof back === 'string' ? (
          <Link to={back} aria-label="Voltar" className="text-muted-foreground flex size-11 items-center justify-center">
            <ChevronLeft className="size-5" />
          </Link>
        ) : (
          <button
            type="button"
            aria-label="Voltar"
            onClick={() => navigate(-1)}
            className="text-muted-foreground flex size-11 items-center justify-center"
          >
            <ChevronLeft className="size-5" />
          </button>
        ))}
      <h1 className="min-w-0 flex-1 truncate text-[22px] leading-7 font-semibold tracking-[-0.01em]">{title}</h1>
      {right}
    </header>
  );
}

/** ‹ nov 2026 › */
export function MonthStepper({ month, onChange }: { month: string; onChange: (delta: number) => void }) {
  return (
    <div className="flex items-center">
      <button
        type="button"
        aria-label="Mês anterior"
        onClick={() => onChange(-1)}
        className="text-muted-foreground flex h-11 w-10 items-center justify-center"
      >
        <ChevronLeft className="size-[18px]" />
      </button>
      <span className="min-w-16 text-center text-sm font-medium">{monthLabel(month)}</span>
      <button
        type="button"
        aria-label="Próximo mês"
        onClick={() => onChange(1)}
        className="text-muted-foreground flex h-11 w-10 items-center justify-center"
      >
        <ChevronRight className="size-[18px]" />
      </button>
    </div>
  );
}

/** Seção de largura total, com linha embaixo. */
export function MSection({ className, ...props }: ComponentProps<'section'>) {
  return <section className={cn('border-b px-5 pt-5 pb-6 last:border-b-0', className)} {...props} />;
}

/** Título de seção (15px) com algo à direita (link, total, nota). */
export function MTitle({ children, right, className }: { children: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-baseline justify-between gap-3', className)}>
      <h2 className="text-[15px] font-semibold">{children}</h2>
      {right}
    </div>
  );
}

/** Link discreto em destaque ("Ver todas", "Ajustar") */
export function MLink({ className, ...props }: ComponentProps<typeof Link>) {
  return <Link className={cn('text-primary text-[13px]', className)} {...props} />;
}

/** Rótulo de grupo de lista ("Movimentos", "Avisos"). */
export function MGroupLabel({ children, right, className }: { children: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-baseline justify-between px-5 pb-1', className)}>
      <h2 className="text-muted-foreground text-xs font-medium">{children}</h2>
      {right}
    </div>
  );
}

/** Nota pequena em cinza */
export function MNote({ className, ...props }: ComponentProps<'p'>) {
  return <p className={cn('text-muted-foreground text-xs leading-[17px]', className)} {...props} />;
}

/** Barra de progresso fina, com traço opcional (ex.: esperado para hoje). */
export function MBar({
  value,
  marker,
  color,
  height = 4,
  className,
}: {
  value: number;
  marker?: number;
  color?: string;
  height?: number;
  className?: string;
}) {
  return (
    <div className={cn('bg-muted relative rounded-full', className)} style={{ height }}>
      <div
        className={cn('absolute inset-y-0 left-0 rounded-full', !color && 'bg-foreground')}
        style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, backgroundColor: color }}
      />
      {marker !== undefined && (
        <div
          className="bg-muted-foreground absolute w-0.5"
          style={{ left: `${Math.max(0, Math.min(1, marker)) * 100}%`, top: -4, bottom: -4 }}
        />
      )}
    </div>
  );
}

/** Interruptor liga/desliga */
export function MSwitch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={cn(
        'flex h-7 w-12 shrink-0 rounded-full p-[3px] transition-colors',
        on ? 'bg-success justify-end' : 'bg-input justify-start',
      )}
    >
      <span className="size-[22px] rounded-full bg-white" />
    </button>
  );
}

/** Abas sublinhadas (Todas · Despesas · …) */
export function MTabs<T extends string>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div className={cn('no-scrollbar flex gap-5 overflow-x-auto border-b', className)} role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            '-mb-px flex h-10 shrink-0 items-center gap-2 border-b-2 text-[15px] whitespace-nowrap',
            value === o.value ? 'border-foreground text-foreground font-medium' : 'text-muted-foreground border-transparent',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Seletor segmentado (Despesa | Receita | Transferência, Escuro | Claro | Sistema) */
export function MSegmented<T extends string>({
  value,
  options,
  onChange,
  className,
  size = 'md',
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  className?: string;
  size?: 'sm' | 'md';
}) {
  return (
    <div role="radiogroup" className={cn('bg-card flex rounded-[9px] border border-[#23252b33] p-[3px] dark:border-[#23252b]', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'flex-1 rounded-md px-3 whitespace-nowrap transition-colors',
            size === 'sm' ? 'h-8 text-[13px]' : 'h-10 text-[15px]',
            value === o.value ? 'bg-muted text-foreground font-medium' : 'text-muted-foreground',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Pílula selecionável (sugestões, contas, datas) */
export function MChip({
  active,
  className,
  ...props
}: ComponentProps<'button'> & { active?: boolean }) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex h-8 items-center gap-2 rounded-lg border px-2.5 text-[13px] whitespace-nowrap',
        active ? 'border-ring bg-accent text-accent-foreground' : 'border-input text-foreground/85',
        className,
      )}
      {...props}
    />
  );
}

/** Botão cheio, claro sobre o fundo escuro (ação principal da tela) */
export function MPrimaryButton({ className, ...props }: ComponentProps<'button'>) {
  return (
    <button
      type="button"
      className={cn(
        'bg-foreground text-background flex h-[46px] w-full items-center justify-center rounded-[10px] text-[15px] font-semibold disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
}

/** Botão contornado */
export function MOutlineButton({ className, ...props }: ComponentProps<'button'>) {
  return (
    <button
      type="button"
      className={cn(
        'border-input flex h-10 items-center justify-center gap-2 rounded-[10px] border px-4 text-sm disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
}

/** Rodapé fixo acima da barra de abas (ex.: "Salvar limite") */
export function MStickyFooter({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'bg-background fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-40 border-t border-[var(--input)]/60 px-5 py-2.5',
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Ponto colorido de conta/categoria */
export function Dot({ color, className }: { color?: string | null; className?: string }) {
  return (
    <span className={cn('size-2 shrink-0 rounded-full', className)} style={{ backgroundColor: color ?? '#6b717d' }} />
  );
}

/** Esqueleto de carregamento */
export function MSkeleton({ className }: { className?: string }) {
  return <div className={cn('bg-muted/60 animate-pulse rounded-md', className)} />;
}

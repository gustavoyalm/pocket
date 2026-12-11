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
    <header className={cn('flex min-h-11 items-center', back ? 'mb-3 gap-2 pr-4 pl-4' : 'mb-3 pr-4 pl-4', className)}>
      {back &&
        (typeof back === 'string' ? (
          <Link to={back} aria-label="Voltar" className="bg-card text-foreground flex size-10 shrink-0 items-center justify-center rounded-full border">
            <ChevronLeft className="size-5" />
          </Link>
        ) : (
          <button
            type="button"
            aria-label="Voltar"
            onClick={() => navigate(-1)}
            className="bg-card text-foreground flex size-10 shrink-0 items-center justify-center rounded-full border"
          >
            <ChevronLeft className="size-5" />
          </button>
        ))}
      <h1 className="min-w-0 flex-1 truncate text-[28px] leading-9 font-semibold tracking-[-0.025em]">{title}</h1>
      {right}
    </header>
  );
}

/** ‹ nov 2026 › */
export function MonthStepper({ month, onChange }: { month: string; onChange: (delta: number) => void }) {
  return (
    <div className="bg-muted flex h-10 items-center rounded-full px-0.5">
      <button
        type="button"
        aria-label="Mês anterior"
        onClick={() => onChange(-1)}
        className="text-muted-foreground flex size-9 items-center justify-center"
      >
        <ChevronLeft className="size-4" />
      </button>
      <span className="min-w-[68px] text-center text-[15px] font-medium">{monthLabel(month)}</span>
      <button
        type="button"
        aria-label="Próximo mês"
        onClick={() => onChange(1)}
        className="text-muted-foreground flex size-9 items-center justify-center"
      >
        <ChevronRight className="size-4" />
      </button>
    </div>
  );
}

/** Seção em cartão solto, com contorno fino e cantos grandes. */
export function MSection({ className, ...props }: ComponentProps<'section'>) {
  return <section className={cn('bg-card mx-4 mb-3 rounded-[22px] border p-5', className)} {...props} />;
}

/**
 * Listas. "tiles" (padrão): cada linha vira um cartão próprio, com contorno e cantos grandes, um
 * embaixo do outro (transações, contas, tags…). "group": um cartão só com divisórias (ajustes, menus).
 * As linhas continuam trazendo a própria divisória (border-t/border-b); aqui ela é ajustada.
 */
export function MList({ className, variant = 'tiles', ...props }: ComponentProps<'div'> & { variant?: 'tiles' | 'group' }) {
  return (
    <div
      className={cn(
        'mx-4 mb-3 empty:hidden',
        variant === 'tiles'
          ? 'flex flex-col gap-2 [&>*]:bg-card [&>*]:overflow-hidden [&>*]:rounded-[18px] [&>*]:border! [&>*]:border-border'
          : 'bg-card overflow-hidden rounded-[22px] border [&>*:first-child]:border-t-0 [&>*:last-child]:border-b-0',
        className,
      )}
      {...props}
    />
  );
}

/** Rótulo de dia/grupo com uma linha fina até a borda ("Hoje ———— 120,00"). */
export function MDayLabel({ children, right, className }: { children: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <div className={cn('text-muted-foreground flex items-center gap-3 px-5 pt-4 pb-2 text-[13px]', className)}>
      <h2 className="shrink-0 font-medium">{children}</h2>
      <span className="bg-border h-px flex-1" />
      {right && <span className="money shrink-0 text-xs">{right}</span>}
    </div>
  );
}

/** Valor em destaque com os centavos em cinza: R$ 144,60 */
export function MMoney({ value, className }: { value: string; className?: string }) {
  const i = value.lastIndexOf(',');
  return (
    <span className={cn('money', className)}>
      {i < 0 ? value : value.slice(0, i)}
      {i >= 0 && <span className="opacity-45">{value.slice(i)}</span>}
    </span>
  );
}

/** Título de seção (15px) com algo à direita (link, total, nota). */
export function MTitle({ children, right, className }: { children: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-baseline justify-between gap-3', className)}>
      <h2 className="text-[17px] font-semibold tracking-[-0.01em]">{children}</h2>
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
    <div className={cn('text-muted-foreground flex items-center gap-3 px-5 pt-1 pb-2 text-[13px]', className)}>
      <h2 className="shrink-0 font-medium">{children}</h2>
      <span className="bg-border h-px flex-1" />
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
    <div role="radiogroup" className={cn('bg-muted flex rounded-full p-[3px]', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'flex-1 rounded-full px-3 whitespace-nowrap transition-colors',
            size === 'sm' ? 'h-8 text-[13px]' : 'h-10 text-[15px]',
            value === o.value ? 'bg-card text-foreground font-semibold shadow-[0_1px_2px_rgba(0,0,0,.08)] dark:bg-[#2c2c30]' : 'text-muted-foreground',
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
        'inline-flex h-8 items-center gap-2 rounded-full border px-3 text-[13px] whitespace-nowrap',
        active ? 'border-primary bg-primary text-primary-foreground' : 'bg-muted border-transparent text-foreground',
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
        'bg-primary text-primary-foreground flex h-[50px] w-full items-center justify-center rounded-full text-[16px] font-semibold disabled:opacity-50',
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
        'bg-card text-foreground flex h-10 items-center justify-center gap-2 rounded-full border px-4 text-sm font-medium disabled:opacity-50',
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
        'bg-background/90 backdrop-blur-xl fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-40 px-4 py-2.5',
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
    <span className={cn('size-2 shrink-0 rounded-full', className)} style={{ backgroundColor: color ?? '#8e8e93' }} />
  );
}

/** Esqueleto de carregamento */
export function MSkeleton({ className }: { className?: string }) {
  return <div className={cn('bg-muted/60 animate-pulse rounded-md', className)} />;
}

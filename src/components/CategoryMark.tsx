import { categoryIcons } from '@/lib/categoryIcons';
import { cn } from '@/lib/utils';

/**
 * Marca da categoria nas listas: o ícone (traço) na cor da categoria, quando tem; senão a bolinha.
 * `size`: 'sm' para linhas de tabela densas, 'md' para listas com mais respiro.
 */
export function CategoryMark({
  icon,
  color,
  size = 'sm',
  className,
}: {
  icon: string | null | undefined;
  color: string;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const Icon = icon ? categoryIcons[icon] : undefined;
  return (
    <span className={cn('inline-flex shrink-0 justify-center', size === 'sm' ? 'w-4' : 'w-5', className)} aria-hidden>
      {Icon ? (
        <Icon className={size === 'sm' ? 'size-3.5' : 'size-4'} style={{ color }} strokeWidth={2} />
      ) : (
        <span className="size-2 rounded-full" style={{ backgroundColor: color }} />
      )}
    </span>
  );
}

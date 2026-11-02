import type { ComponentProps } from 'react';
import { DEFAULT_TAG_COLOR, type Tag } from '@/lib/tags';
import { cn } from '@/lib/utils';

type Props = Omit<ComponentProps<'span'>, 'color'> & {
  tag: Pick<Tag, 'name' | 'color'>;
  size?: 'sm' | 'xs';
  /** Realce no hover (quando a tag é clicável) */
  interactive?: boolean;
};

/**
 * Tag discreta: borda neutra + bolinha com a cor da tag (mesmo idioma das categorias e do selo de parcela).
 * A cor fica só na bolinha, para a tabela não virar um arco-íris.
 */
export function TagChip({ tag, size = 'sm', interactive, className, ...props }: Props) {
  return (
    <span
      className={cn(
        'text-muted-foreground inline-flex max-w-full shrink-0 items-center gap-1 rounded border px-1.5 whitespace-nowrap',
        size === 'sm' ? 'text-[11px] leading-[18px]' : 'text-[10px] leading-4',
        interactive && 'hover:border-foreground/30 hover:text-foreground cursor-pointer transition-colors',
        className,
      )}
      {...props}
    >
      <span
        className={cn('shrink-0 rounded-full', size === 'sm' ? 'size-1.5' : 'size-1')}
        style={{ backgroundColor: tag.color ?? DEFAULT_TAG_COLOR }}
      />
      <span className="truncate">{tag.name || 'tag'}</span>
    </span>
  );
}

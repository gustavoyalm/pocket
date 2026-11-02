import { cn } from '@/lib/utils';

export function Logo({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-center gap-1.5 font-semibold tracking-tight', className)}>
      <svg viewBox="0 0 16 16" className="text-primary size-4" aria-hidden>
        <rect x="1" y="9" width="3" height="6" fill="currentColor" />
        <rect x="6.5" y="5" width="3" height="10" fill="currentColor" />
        <rect x="12" y="1" width="3" height="14" fill="currentColor" />
      </svg>
      <span className="text-base">pocket</span>
    </div>
  );
}

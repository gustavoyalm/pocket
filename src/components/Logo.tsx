import { useId } from 'react';
import { cn } from '@/lib/utils';

/** Marca do pocket (bolso com moeda) — mesma arte do ícone do app, recortada num bloco quadrado. */
export function LogoMark({ className }: { className?: string }) {
  // ids únicos: a marca pode aparecer mais de uma vez na página
  const id = useId().replace(/:/g, '');
  const g = (n: string) => `${id}-${n}`;
  return (
    <svg viewBox="20 21 68 68" className={cn('size-6 shrink-0', className)} aria-hidden>
      <defs>
        <linearGradient id={g('bg')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3A3A3C" />
          <stop offset=".55" stopColor="#1F1F21" />
          <stop offset="1" stopColor="#0B0B0C" />
        </linearGradient>
        <linearGradient id={g('coin')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFE48A" />
          <stop offset=".5" stopColor="#FFC53D" />
          <stop offset="1" stopColor="#E0900F" />
        </linearGradient>
        <linearGradient id={g('coinIn')} x1="1" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#FFE07A" />
          <stop offset="1" stopColor="#F5A623" />
        </linearGradient>
        <linearGradient id={g('pocket')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#DCDCE0" />
        </linearGradient>
      </defs>
      <rect x="20" y="21" width="68" height="68" rx="15" fill={`url(#${g('bg')})`} />
      <circle cx="54" cy="40" r="13" fill={`url(#${g('coin')})`} />
      <circle cx="54" cy="40" r="9.6" fill={`url(#${g('coinIn')})`} />
      <path d="M47.6 37.2A7 7 0 0 1 52.2 33.2" stroke="#FFF8DF" strokeWidth="1.8" strokeLinecap="round" fill="none" />
      <path
        d="M36 48H72Q76 48 75.6 52L73.5 72Q73.2 75 70.5 76.4L56.5 83.2Q54 84.4 51.5 83.2L37.5 76.4Q34.8 75 34.5 72L32.4 52Q32 48 36 48Z"
        fill={`url(#${g('pocket')})`}
      />
      <path
        d="M35.3 53.6H72.7"
        stroke="#A1A1A6"
        strokeWidth="1"
        strokeDasharray="2.2 1.8"
        strokeLinecap="round"
        opacity=".75"
      />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-center gap-2 font-semibold tracking-tight', className)}>
      <LogoMark />
      <span className="text-[15px]">pocket</span>
    </div>
  );
}

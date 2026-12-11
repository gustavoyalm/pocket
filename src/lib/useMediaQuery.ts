import { useSyncExternalStore } from 'react';

/** true enquanto a media query casa (ex.: '(min-width: 768px)'); acompanha redimensionamento/rotação. */
export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (onChange) => {
      const mql = matchMedia(query);
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    },
    () => matchMedia(query).matches,
  );
}

/** Celular: abaixo do breakpoint md do Tailwind (768px) */
export const useIsMobile = () => !useMediaQuery('(min-width: 768px)');

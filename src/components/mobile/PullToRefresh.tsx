import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';

const THRESHOLD = 70; // px (já amortecido) para disparar
const MAX = 110;

/**
 * Puxar para atualizar (celular): com a página no topo, arrastar para baixo
 * recarrega as consultas da tela. Ignora toques dentro de folhas e diálogos (elementos fixos).
 */
export function PullToRefresh() {
  const qc = useQueryClient();
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const start = useRef<number | null>(null);
  const pullRef = useRef(0);
  const busy = useRef(false);

  useEffect(() => {
    const set = (v: number) => {
      pullRef.current = v;
      setPull(v);
    };
    const onStart = (e: TouchEvent) => {
      const target = e.target as Element | null;
      if (busy.current || window.scrollY > 0 || e.touches.length !== 1) return;
      if (target?.closest('.fixed, [role="dialog"], [data-no-ptr]')) return;
      start.current = e.touches[0].clientY;
    };
    const onMove = (e: TouchEvent) => {
      if (start.current === null) return;
      const dy = e.touches[0].clientY - start.current;
      if (dy <= 0 || window.scrollY > 0) {
        if (pullRef.current) set(0);
        return;
      }
      // amortecido: quanto mais puxa, menos anda
      set(Math.min(MAX, dy * 0.45));
    };
    const onEnd = async () => {
      if (start.current === null) return;
      start.current = null;
      if (pullRef.current < THRESHOLD) return set(0);
      busy.current = true;
      setRefreshing(true);
      set(THRESHOLD);
      try {
        await qc.refetchQueries({ type: 'active' });
      } finally {
        busy.current = false;
        setRefreshing(false);
        set(0);
      }
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', onEnd);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    };
  }, [qc]);

  if (!pull && !refreshing) return null;
  const ready = pull >= THRESHOLD;
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 z-50 flex justify-center"
      style={{ top: `calc(env(safe-area-inset-top) + ${pull - 28}px)`, transition: start.current === null ? 'top .2s' : undefined }}
    >
      <span className="bg-card flex size-9 items-center justify-center rounded-full border shadow-md">
        <RefreshCw
          className={refreshing ? 'size-4 animate-spin' : 'size-4'}
          style={{
            transform: refreshing ? undefined : `rotate(${pull * 3}deg)`,
            opacity: ready || refreshing ? 1 : 0.5,
          }}
        />
        <span className="sr-only">{refreshing ? 'Atualizando' : ready ? 'Solte para atualizar' : 'Puxe para atualizar'}</span>
      </span>
    </div>
  );
}

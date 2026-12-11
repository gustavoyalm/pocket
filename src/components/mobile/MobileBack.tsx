import { Link } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';

/** "‹ Relatórios": volta no celular para telas que ainda usam o layout do desktop */
export function MobileBack({ to, label }: { to: string; label: string }) {
  return (
    <Link to={to} className="text-muted-foreground -ml-1 flex h-9 items-center gap-1 text-sm md:hidden">
      <ChevronLeft className="size-[18px]" />
      {label}
    </Link>
  );
}

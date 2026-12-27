import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface Props {
  title: string;
  total: number;
  unread?: number;
  loading: boolean;
  refresh: () => void;
  description: string;
  action?: React.ReactNode;
}

export function InboxHeader({ title, total, unread, loading, refresh, action, description }: Props) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <div className="min-w-0 flex-1">
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
        <p className="mt-1 hidden text-sm text-muted-foreground sm:block">{description}</p>
        <p className="text-sm text-muted-foreground" role="status">
          {loading ? 'Consultando…' : total === 1 ? '1 resultado' : `${total} resultados`}
          {!!unread && <span className="text-primary"> · {unread} sin leer</span>}
        </p>
      </div>
      {action}
      <Button size="sm" variant="outline" aria-label="Actualizar" disabled={loading} onClick={refresh}>
        <RefreshCw className={loading ? 'motion-safe:animate-spin' : ''} /><span className="hidden md:inline">Actualizar</span>
      </Button>
    </header>
  );
}

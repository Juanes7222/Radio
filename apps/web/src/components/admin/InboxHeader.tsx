import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface Props {
  title: string;
  total: number;
  unread?: number;
  loading: boolean;
  refresh: () => void;
  description: string;
}

export function InboxHeader({ title, total, unread, loading, refresh, description }: Props) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span role="status">{loading ? 'Consultando…' : total === 1 ? '1 resultado' : `${total} resultados`}</span>
        {!!unread && <span className="text-primary">{unread} sin leer en la bandeja</span>}
        <Button size="sm" variant="outline" disabled={loading} onClick={refresh}><RefreshCw />Actualizar</Button>
      </div>
    </header>
  );
}

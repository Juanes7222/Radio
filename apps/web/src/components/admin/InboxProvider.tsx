import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { useAdminApi } from '@/hooks/useAdminApi';
import { useAdminAuth } from '@/hooks/useAdminAuth';

interface Inbox {
  label: string;
  path: string;
  count: number | null;
}

const InboxContext = createContext<Inbox[]>([]);

export function InboxProvider({ children }: { children: ReactNode }) {
  const { getPendingRequests, getPrayerRequests, getFeedbackMessages } = useAdminApi();
  const { hasPermission } = useAdminAuth();
  const [counts, setCounts] = useState<Record<string, number | null>>({});
  const sources = useCallback(() => [
    { label: 'Solicitudes', path: '/admin/requests', allowed: hasPermission('requests'),
      read: async () => {
        const result = await getPendingRequests();
        const page = result.page;
        if (page && typeof page === 'object' && 'total' in page && typeof page.total === 'number') return page.total;
        return result.rows.length;
      } },
    { label: 'Oración', path: '/admin/prayer', allowed: hasPermission('prayer'),
      read: async () => (await getPrayerRequests({ limit: 1 })).counts.PENDIENTE },
    { label: 'Opiniones', path: '/admin/feedback', allowed: hasPermission('feedback'),
      read: async () => (await getFeedbackMessages({ limit: 1 })).counts.PENDIENTE },
  ].filter(source => source.allowed), [getPendingRequests, getPrayerRequests, getFeedbackMessages, hasPermission]);

  useEffect(() => {
    let generation = 0;
    const update = async () => {
      if (document.hidden) return;
      const id = ++generation;
      const entries = await Promise.all(sources().map(async source => {
        try {
          return [source.path, await source.read()] as const;
        } catch {
          return [source.path, null] as const;
        }
      }));
      if (generation === id) setCounts(Object.fromEntries(entries));
    };
    void update();
    const timer = setInterval(update, 60_000);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('panel:inbox', update);
    return () => {
      generation++;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('panel:inbox', update);
    };
  }, [sources]);

  const inboxes = sources().map(({ path, label }) => ({ path, label, count: counts[path] ?? null }));
  return <InboxContext.Provider value={inboxes}>{children}</InboxContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useInboxes() {
  return useContext(InboxContext);
}

export function PendingList() {
  const inboxes = useInboxes();
  return (
    <div className="divide-y divide-border">
      {inboxes.map(({ path, label, count }) => (
        <Link key={path} to={path} className="flex min-h-11 items-center gap-3 rounded-md px-2 text-sm hover:bg-accent">
          {label}
          <span className={count ? "ml-auto font-semibold tabular-nums text-primary" : "ml-auto text-muted-foreground"}>{count ?? 'Sin datos'}</span>
          <ChevronRight className="size-4 text-faint" />
        </Link>
      ))}
    </div>
  );
}

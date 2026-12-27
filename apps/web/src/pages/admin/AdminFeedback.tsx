import { InboxFilters, InboxList } from '@/components/admin/InboxList';
import { InboxHeader } from '@/components/admin/InboxHeader';
import { usePanelPreference } from '@/hooks/usePanelPreference';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  Copy,
  MailOpen,
  MessageSquareText,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { AdminPagination } from '@/components/ui-custom/AdminPagination';
import { ConfirmDialog } from '@/components/ui-custom/ConfirmDialog';
import { useAdminApi } from '@/hooks/useAdminApi';
import { timeAgo } from '@/lib/format';
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_CATEGORY_LABELS,
  FEEDBACK_STATUSES,
  type FeedbackCategory,
  type FeedbackMessage,
  type FeedbackStatus,
  type FeedbackStatusCounts,
} from '@radio/types';

const STATUSES = Object.values(FEEDBACK_STATUSES);
const CATEGORIES = Object.values(FEEDBACK_CATEGORIES);

const STATUS_META: Record<FeedbackStatus, { label: string; dot: string }> = {
  PENDIENTE: {
    label: 'Pendiente',
    dot: 'bg-warning',
  },
  RESUELTO: {
    label: 'Resuelto',
    dot: 'bg-success',
  },
  DESCARTADO: {
    label: 'Descartado',
    dot: 'bg-faint',
  },
};

type EstadoFilter = FeedbackStatus | 'all';
type CategoriaFilter = FeedbackCategory | 'all';

/** The inbox polls itself; without this the team only sees a message on reload. */
const POLL_INTERVAL_MS = 60_000;
const PAGE_SIZE = 20;

export default function AdminFeedback() {
  const { getFeedbackMessages, updateFeedbackStatus, markFeedbackRead, deleteFeedbackMessage } =
    useAdminApi();

  const [messages, setMessages] = useState<FeedbackMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [counts, setCounts] = useState<FeedbackStatusCounts | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const [estadoFilter, setEstadoFilter] = usePanelPreference<EstadoFilter>('feedback.status', 'all',
    (value): value is EstadoFilter => value === 'all' || STATUSES.some(status => status === value));
  const [categoriaFilter, setCategoriaFilter] = usePanelPreference<CategoriaFilter>('feedback.category', 'all',
    (value): value is CategoriaFilter => value === 'all' || CATEGORIES.some(category => category === value));
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState(searchInput.trim());

  const [incoming, setIncoming] = useState(false);
  const [selection, setSelection] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<FeedbackMessage | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const appliedSearchRef = useRef(searchInput.trim());

  const lastPage = useRef<string | null>(null);
  const latest = useRef(0);
  const load = useCallback(
    (silent = false) => {
      const id = ++latest.current;
      return getFeedbackMessages({
        page,
        limit: PAGE_SIZE,
        estado: estadoFilter === 'all' ? undefined : estadoFilter,
        categoria: categoriaFilter === 'all' ? undefined : categoriaFilter,
        search: search || undefined,
      })
        .then((data) => {
          if (latest.current !== id) return;
          const snapshot = JSON.stringify(data.rows);
          if (silent && (window.scrollY > 100 || document.querySelector('[data-feedback-selected], [role="dialog"]'))) {
            setIncoming(snapshot !== lastPage.current);
            setError(null);
            return;
          }
          lastPage.current = snapshot;
          setIncoming(false);
          setSelection(ids => ids.filter(key => data.rows.some(row => row.id === key)));
          setMessages(data.rows);
          setTotal(data.total);
          setTotalPages(data.totalPages);
          setCounts(data.counts);
          setUnreadCount(data.unreadCount);
          setError(null);
          setNow(Date.now());
        })
        .catch(() => id === latest.current && setError('No se pudieron cargar los mensajes. Inténtalo de nuevo.'))
        .finally(() => {
          if (latest.current === id) setLoading(false);
        });
    },
    [getFeedbackMessages, page, estadoFilter, categoriaFilter, search]
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const id = setInterval(() => void load(true), POLL_INTERVAL_MS);
    return () => clearInterval(id);
  }, [load]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchInput.trim();
      if (next !== appliedSearchRef.current) {
        appliedSearchRef.current = next;
        setSearch(next);
        setPage(1);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const handleRefresh = useCallback(() => {
    setLoading(true);
    setError(null);
    void load();
  }, [load]);

  const markSelected = async () => {
    setBulkBusy(true);
    try {
      const results = await Promise.allSettled(selection.map(id => markFeedbackRead(id)));
      const failed = selection.filter((_, index) => results[index].status === 'rejected');
      setSelection(failed);
      if (failed.length) toast.error(`Quedan ${failed.length} mensajes sin marcar. Vuelve a intentarlo.`);
      else toast.success('Mensajes marcados como leídos');
      await load();
    } finally {
      setBulkBusy(false);
    }
  };

  const handleQuickStatus = async (id: string, estado: FeedbackStatus) => {
    setBusyId(id);
    try {
      await updateFeedbackStatus(id, { estado });
      window.dispatchEvent(new Event('panel:inbox'));
      await load();
    } catch {
      toast.error('Error al cambiar el estado.');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkRead = async (id: string) => {
    setBusyId(id);
    try {
      await markFeedbackRead(id);
      await load();
    } catch {
      toast.error('Error al marcar como leído.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setPendingDelete(null);
    setBusyId(id);
    try {
      await deleteFeedbackMessage(id);
      window.dispatchEvent(new Event('panel:inbox'));
      if (messages.length === 1 && page > 1) setPage((current) => current - 1);
      else await load();
    } catch {
      toast.error('Error al eliminar el mensaje.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyContact = async (contact: string) => {
    try {
      await navigator.clipboard.writeText(contact);
      toast.success('Contacto copiado');
    } catch {
      toast.error('No se pudo copiar. Cópielo manualmente.');
    }
  };

  const emptyMessage = search
    ? `Sin resultados para "${search}"`
    : estadoFilter !== 'all' || categoriaFilter !== 'all'
      ? 'No hay mensajes con esos filtros'
      : 'Aún no hay mensajes. Cuando alguien escriba, aparecerá aquí.';

  return (
    <div className="space-y-3">
      <InboxHeader title="Opiniones" description="Mensajes privados para el equipo de la emisora."
        total={total} unread={unreadCount} loading={loading} refresh={handleRefresh} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <InboxFilters<FeedbackStatus> value={estadoFilter}
          options={STATUSES.map(value => ({ value, label: STATUS_META[value].label, count: counts?.[value] }))}
          onChange={value => { setEstadoFilter(value); setPage(1); }}
          category={categoriaFilter === 'all' ? undefined : FEEDBACK_CATEGORY_LABELS[categoriaFilter]}>
          <p className="text-sm font-semibold">Motivo</p>
          <Select
            value={categoriaFilter}
            onValueChange={(value) => {
              setCategoriaFilter(value as CategoriaFilter);
              setPage(1);
            }}
          >
            <SelectTrigger aria-label="Motivo" className="h-9 w-full border-border bg-sunken text-sm">
              <SelectValue placeholder="Motivo…" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos los motivos</SelectItem>
              {CATEGORIES.map((category) => (
                <SelectItem key={category} value={category}>
                  {FEEDBACK_CATEGORY_LABELS[category]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </InboxFilters>
        <div className="relative min-w-0 flex-[1_1_16rem] sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
          <Input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Mensaje, nombre o contacto…"
            aria-label="Buscar por mensaje, nombre o contacto"
            className="h-9 border-border bg-sunken pl-9 text-sm placeholder:text-faint focus-visible:ring-primary/20"
          />
        </div>
      </div>

      {incoming && <Button variant="outline" onClick={handleRefresh}>Hay cambios · Actualizar</Button>}
      {selection.length > 0 && (
        <div data-feedback-selected className="flex flex-wrap items-center gap-2">
          <Button disabled={bulkBusy} onClick={() => void markSelected()}>Marcar como leídos ({selection.length})</Button>
          <Button variant="ghost" onClick={() => setSelection([])}>Cancelar selección</Button>
        </div>
      )}
      {error ? (
        <Card className="border-destructive/20 bg-destructive/5">
          <CardContent className="py-10 text-center">
            <p className="text-sm text-muted-foreground">{error}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              className="mt-3 gap-2 active:scale-[0.97]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reintentar
            </Button>
          </CardContent>
        </Card>
      ) : loading && messages.length === 0 ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="animate-pulse rounded-2xl border border-border bg-card p-5"
              style={{ opacity: 1 - index * 0.12 }}
            >
              <div className="space-y-3">
                <div className="h-3 w-1/3 rounded bg-border" />
                <div className="h-4 w-full rounded bg-border" />
                <div className="h-4 w-4/5 rounded bg-border" />
              </div>
            </div>
          ))}
        </div>
      ) : messages.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-14 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-sunken ring-1 ring-border">
              <MessageSquareText className="h-5 w-5 text-faint" />
            </span>
            <p className="mt-4 font-medium">Sin mensajes aquí</p>
            <p className="mx-auto mt-1 max-w-[42ch] text-sm leading-relaxed text-muted-foreground">
              {emptyMessage}
            </p>
            {(search || estadoFilter !== 'all' || categoriaFilter !== 'all') && (
              <Button
                variant="outline"
                size="sm"
                className="mt-4 rounded-full active:scale-[0.97]"
                onClick={() => {
                  setSearch('');
                  setSearchInput('');
                  setEstadoFilter('all');
                  setCategoriaFilter('all');
                  setPage(1);
                }}
              >
                Limpiar filtros
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <InboxList key={`${page}|${estadoFilter}|${categoriaFilter}|${search}`} items={messages} busy={bulkBusy}
          onToggle={id => setSelection(ids => ids.includes(id) ? ids.filter(key => key !== id) : [...ids, id])}
          describe={item => ({
            id: item.id, name: item.nombre || 'Anónimo', text: item.mensaje,
            unread: !item.readAt, selected: selection.includes(item.id),
            time: timeAgo(item.createdAt, now),
            date: new Date(item.createdAt).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short' }),
            status: STATUS_META[item.estado].label, dot: STATUS_META[item.estado].dot,
            category: FEEDBACK_CATEGORY_LABELS[item.categoria],
          })}
          actions={item => (
            <>
              <Select value={item.estado} onValueChange={status => void handleQuickStatus(item.id, status as FeedbackStatus)} disabled={busyId === item.id}>
                <SelectTrigger aria-label="Estado del mensaje" className="w-auto gap-2"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {STATUSES.map(status => <SelectItem key={status} value={status}>{STATUS_META[status].label}</SelectItem>)}
                </SelectContent>
              </Select>
              {!item.readAt && <Button variant="ghost" size="icon" aria-label="Marcar como leído" title="Marcar como leído"
                onClick={() => void handleMarkRead(item.id)} disabled={busyId === item.id}><MailOpen /></Button>}
              <Button variant="ghost" size="icon" className="ml-auto hover:text-destructive" aria-label="Eliminar mensaje"
                onClick={() => setPendingDelete(item)} disabled={busyId === item.id}><Trash2 /></Button>
            </>
          )}
          extra={({ contacto }) => contacto && (
            <Button variant="outline" size="sm" className="h-auto max-w-full whitespace-normal py-2 [overflow-wrap:anywhere]"
              onClick={() => void handleCopyContact(contacto)} aria-label={`Copiar contacto · ${contacto}`}><Copy />{contacto}</Button>
          )} />
      )}

      {total > 0 && (
        <AdminPagination
          page={page}
          totalPages={totalPages}
          onPageChange={setPage}
          label={`${total} mensajes · Página ${page} de ${Math.max(1, totalPages)}`}
        />
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title="¿Eliminar este mensaje?"
        description={
          pendingDelete?.nombre
            ? `El mensaje de ${pendingDelete.nombre} se retirará de la bandeja. Esta acción no se puede deshacer.`
            : 'Este mensaje anónimo se retirará de la bandeja. Esta acción no se puede deshacer.'
        }
        confirmLabel="Eliminar"
        loading={busyId !== null}
        onConfirm={() => pendingDelete && void handleDelete(pendingDelete.id)}
      />
    </div>
  );
}

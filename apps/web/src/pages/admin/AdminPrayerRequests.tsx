import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { InboxHeader } from '@/components/admin/InboxHeader';
import { usePanelPreference } from '@/hooks/usePanelPreference';
import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { toast } from 'sonner';
import {
  Heart,
  RefreshCw,
  Save,
  MailOpen,
  Reply,
  Search,
  Trash2,
  Sparkles,
  ArrowUpRight,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { InboxFilters, InboxList } from '@/components/admin/InboxList';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { AdminPagination } from '@/components/ui-custom/AdminPagination';
import { ConfirmDialog } from '@/components/ui-custom/ConfirmDialog';
import { useAdminApi } from '@/hooks/useAdminApi';
import { usePrayerEvents } from '@/hooks/usePrayerEvents';
import { timeAgo } from '@/lib/format';
import { PRAYER_STATUS, type PrayerRequest, type PrayerStatus, type PrayerStatusCounts } from '@radio/types';

const STATUSES = Object.values(PRAYER_STATUS);

const STATUS_META: Record<PrayerStatus, { label: string; dot: string }> = {
  PENDIENTE: { label: 'Pendiente', dot: 'bg-warning' },
  EN_REVISION: { label: 'En revisión', dot: 'bg-info' },
  RESPONDIDA: { label: 'Respondida', dot: 'bg-success' },
  CERRADA: { label: 'Cerrada', dot: 'bg-faint' },
};

type EstadoFilter = PrayerStatus | 'all';
const PAGE_SIZE = 20;
const EMPTY_SELECTION: ReadonlySet<string> = new Set<string>();

export default function AdminPrayerRequests() {
  const {
    getPrayerRequests,
    updatePrayerRequest,
    markPrayerRequestRead,
    deletePrayerRequest,
    bulkMarkPrayerRequestsRead,
    bulkUpdatePrayerRequestStatus,
    bulkDeletePrayerRequests,
  } = useAdminApi();
  const shouldReduceMotion = useReducedMotion();

  const [requests, setRequests] = useState<PrayerRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [estadoFilter, setEstadoFilter] = usePanelPreference<EstadoFilter>('prayer.status', 'all',
    (value): value is EstadoFilter => value === 'all' || STATUSES.some(status => status === value));
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState(searchInput.trim());
  const [counts, setCounts] = useState<PrayerStatusCounts | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PrayerRequest | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const [selection, setSelection] = useState<{ key: string; ids: Set<string> }>({ key: '', ids: new Set() });
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkStatusValue, setBulkStatusValue] = useState<PrayerStatus | ''>('');
  const [pendingBulkDelete, setPendingBulkDelete] = useState(false);

  const viewKey = `${page}|${estadoFilter}|${search}`;
  const selectedIds = selection.key === viewKey ? selection.ids : EMPTY_SELECTION;
  const updateSelection = (ids: Set<string>) => setSelection({ key: viewKey, ids });

  const [editingRequest, setEditingRequest] = useState<PrayerRequest | null>(null);
  const [formName, setFormName] = useState('');
  const [formRequest, setFormRequest] = useState('');
  const [formEstado, setFormEstado] = useState<PrayerStatus>('PENDIENTE');
  const [formRespuesta, setFormRespuesta] = useState('');
  const [discard, setDiscard] = useState(false);
  const [incoming, setIncoming] = useState(0);
  const dirty = !!editingRequest && (formName !== editingRequest.name || formRequest !== editingRequest.request ||
    formEstado !== editingRequest.estado || formRespuesta !== (editingRequest.respuesta ?? ''));
  useUnsavedChanges('Oración', dirty);
  const closeEditor = () => {
    if (saving) return;
    if (dirty) setDiscard(true);
    else setEditingRequest(null);
  };
  const [saving, setSaving] = useState(false);

  const appliedSearchRef = useRef(searchInput.trim());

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

  const latest = useRef(0);
  const load = useCallback(
    () => {
      const id = ++latest.current;
      return getPrayerRequests({
        page,
        limit: PAGE_SIZE,
        estado: estadoFilter === 'all' ? undefined : estadoFilter,
        search: search || undefined,
      })
        .then((data) => {
          if (latest.current !== id) return;
          setIncoming(0);
          setRequests(data.rows);
          setTotal(data.total);
          setTotalPages(data.totalPages);
          setCounts(data.counts);
          setUnreadCount(data.unreadCount);
          setError(null);
          setNow(Date.now());
        })
        .catch(() => id === latest.current && setError('No se pudieron cargar las peticiones. Inténtalo de nuevo.'))
        .finally(() => { if (latest.current === id) setLoading(false); });
    },
    [getPrayerRequests, page, estadoFilter, search]
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  usePrayerEvents(() => {
    setIncoming(count => count + 1);
    window.dispatchEvent(new Event('panel:inbox'));
  });

  const handleRefresh = useCallback(() => {
    setLoading(true);
    setError(null);
    void load();
  }, [load]);

  const handleQuickStatus = async (id: string, estado: PrayerStatus) => {
    setBusyId(id);
    try {
      await updatePrayerRequest(id, { estado });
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
      await markPrayerRequestRead(id);
      await load();
    } catch {
      toast.error('Error al marcar como leída.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (reqId: string) => {
    setPendingDelete(null);
    setBusyId(reqId);
    try {
      await deletePrayerRequest(reqId);
      window.dispatchEvent(new Event('panel:inbox'));
      if (requests.length === 1 && page > 1) setPage((p) => p - 1);
      else await load();
    } catch {
      toast.error('Error al eliminar la petición.');
    } finally {
      setBusyId(null);
    }
  };

  const openEditor = (req: PrayerRequest) => {
    setEditingRequest(req);
    setFormName(req.name);
    setFormRequest(req.request);
    setFormEstado(req.estado);
    setFormRespuesta(req.respuesta ?? '');
  };

  const toggleSelected = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    updateSelection(next);
  };

  const allOnPageSelected = requests.length > 0 && requests.every((req) => selectedIds.has(req.id));
  const toggleSelectAll = () => updateSelection(allOnPageSelected ? new Set() : new Set(requests.map((r) => r.id)));

  const runBulk = async (action: () => Promise<string>) => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    setBulkBusy(true);
    try {
      const message = await action();
      window.dispatchEvent(new Event('panel:inbox'));
      toast.success(message);
      updateSelection(new Set());
      setBulkStatusValue('');
      await load();
    } catch {
      toast.error('No se pudo actualizar la selección. Inténtalo de nuevo.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkRead = () =>
    runBulk(async () => {
      const { count } = await bulkMarkPrayerRequestsRead([...selectedIds]);
      return `${count} petición${count === 1 ? '' : 'es'} marcada${count === 1 ? '' : 's'} como leída`;
    });
  const handleBulkStatus = (estado: PrayerStatus) =>
    runBulk(async () => {
      const { count } = await bulkUpdatePrayerRequestStatus([...selectedIds], estado);
      return `Estado actualizado en ${count} petición${count === 1 ? '' : 'es'}`;
    });
  const handleBulkDelete = () =>
    runBulk(async () => {
      const ids = [...selectedIds];
      const { count } = await bulkDeletePrayerRequests(ids);
      if (requests.length === ids.length && page > 1) setPage((p) => p - 1);
      return `${count} petición${count === 1 ? '' : 'es'} eliminada${count === 1 ? '' : 's'}`;
    });

  const handleSaveEdit = async () => {
    if (!editingRequest || !formName.trim() || !formRequest.trim()) return;
    setSaving(true);
    try {
      await updatePrayerRequest(editingRequest.id, {
        name: formName.trim(),
        request: formRequest.trim(),
        estado: formEstado,
        respuesta: formRespuesta.trim(),
      });
      window.dispatchEvent(new Event('panel:inbox'));
      setEditingRequest(null);
      await load();
    } catch {
      toast.error('Error al guardar los cambios.');
    } finally {
      setSaving(false);
    }
  };

  const emptyMessage = search
    ? `Sin resultados para "${search}"`
    : estadoFilter !== 'all'
      ? 'No hay peticiones con ese estado'
      : 'Aún no hay peticiones. Cuando alguien escriba, aparecerá aquí como una carta.';

  return (
    <div className="space-y-3">
      <InboxHeader title="Peticiones de oración" description="Revisa y responde las peticiones de los oyentes."
        total={total} unread={unreadCount} loading={loading} refresh={handleRefresh} />

      {incoming > 0 && <Button variant="outline" onClick={handleRefresh}>Ver nuevas peticiones ({incoming})</Button>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <InboxFilters<PrayerStatus> value={estadoFilter}
          options={STATUSES.map(value => ({ value, label: STATUS_META[value].label, count: counts?.[value] }))}
          onChange={value => { setEstadoFilter(value); setPage(1); }} />
        <div className="relative min-w-0 flex-[1_1_16rem] sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
              aria-label="Buscar por nombre o petición" placeholder="Nombre o petición…"
            className="h-9 border-border bg-sunken pl-9 text-sm placeholder:text-faint focus-visible:ring-primary/20"
          />
        </div>
    </div>

      <div className="space-y-2">
        <AnimatePresence>
          {selectedIds.size > 0 && (
            <motion.div
              initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-sunken/80 px-3 py-2.5 backdrop-blur supports-[backdrop-filter]:bg-sunken/60"
            >
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-2 rounded-full bg-primary px-2.5 py-1 font-mono text-xs font-semibold text-primary-foreground">
                  {selectedIds.size}
                </span>
                <span className="text-sm text-muted-foreground">
                  {selectedIds.size === 1 ? 'seleccionada' : 'seleccionadas'}
                </span>
                <button
                  type="button"
                  onClick={() => updateSelection(new Set())}
                  className="font-mono text-xs text-faint underline decoration-border underline-offset-4 hover:text-foreground"
                >
                  Limpiar
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void handleBulkRead()}
                  disabled={bulkBusy}
                  className="h-7 gap-1.5 rounded-full border-border bg-card text-xs active:scale-[0.97]"
                >
                  <MailOpen className="h-3.5 w-3.5" />
                  Marcar leídas
                </Button>
                <Select
                  value={bulkStatusValue}
                  onValueChange={(v) => {
                    setBulkStatusValue(v as PrayerStatus);
                    void handleBulkStatus(v as PrayerStatus);
                  }}
                  disabled={bulkBusy}
                >
                  <SelectTrigger className="h-7 w-[148px] rounded-full border-border bg-card text-xs">
                    <SelectValue placeholder="Cambiar estado…" />
                  </SelectTrigger>
                  <SelectContent>
                    {STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {STATUS_META[s].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPendingBulkDelete(true)}
                  disabled={bulkBusy}
                  className="h-7 gap-1 rounded-full border-destructive/20 bg-card text-xs text-destructive hover:bg-destructive/10 hover:text-destructive active:scale-[0.97]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Eliminar
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {!loading && requests.length > 0 && (
          <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 self-start text-xs text-muted-foreground">
            <Checkbox checked={allOnPageSelected} onCheckedChange={toggleSelectAll} className="border-border data-[state=checked]:bg-primary data-[state=checked]:border-primary" />
            {allOnPageSelected ? 'Deseleccionar página' : 'Seleccionar página'}
          </label>
        )}
      </div>
      {error ? (
        <Card className="border-destructive/20 bg-destructive/5">
          <CardContent className="py-10 text-center">
            <p className="text-sm text-muted-foreground">{error}</p>
            <Button variant="outline" size="sm" onClick={handleRefresh} className="mt-3 gap-2 active:scale-[0.97]">
              <RefreshCw className="h-3.5 w-3.5" />
              Reintentar
            </Button>
          </CardContent>
        </Card>
      ) : loading && requests.length === 0 ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="animate-pulse rounded-2xl border border-border bg-card p-5"
              style={{ opacity: 1 - i * 0.12 }}
            >
              <div className="flex gap-3">
                <div className="h-4 w-4 rounded bg-border" />
                <div className="flex-1 space-y-3">
                  <div className="h-3 w-1/4 rounded bg-border" />
                  <div className="h-4 w-full rounded bg-border" />
                  <div className="h-4 w-5/6 rounded bg-border" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : requests.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-14 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-sunken ring-1 ring-border">
              <Heart className="h-5 w-5 text-faint" />
            </span>
            <p className="mt-4 font-medium">Sin peticiones aquí</p>
            <p className="mx-auto mt-1 max-w-[42ch] text-sm leading-relaxed text-muted-foreground">{emptyMessage}</p>
            {(search || estadoFilter !== 'all') && (
              <Button
                variant="outline"
                size="sm"
                className="mt-4 rounded-full active:scale-[0.97]"
                onClick={() => {
                  setSearch('');
                  setSearchInput('');
                  setEstadoFilter('all');
                  setPage(1);
                }}
              >
                Limpiar filtros
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <InboxList key={viewKey} items={requests} busy={bulkBusy}
          onToggle={toggleSelected}
          describe={item => ({
            id: item.id, name: item.name, text: item.request,
            unread: !item.readAt, selected: selectedIds.has(item.id),
            time: timeAgo(item.createdAt, now),
            date: new Date(item.createdAt).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short' }),
            status: STATUS_META[item.estado].label, dot: STATUS_META[item.estado].dot,
          })}
          actions={item => (
            <>
              <Button size="sm" className="max-sm:w-full" onClick={() => openEditor(item)} disabled={busyId === item.id}>
                <Reply />{item.respuesta ? 'Editar respuesta' : 'Responder'}
              </Button>
              <Select value={item.estado} onValueChange={status => void handleQuickStatus(item.id, status as PrayerStatus)} disabled={busyId === item.id}>
                <SelectTrigger aria-label="Estado del mensaje" className="w-auto gap-2"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {STATUSES.map(status => <SelectItem key={status} value={status}>{STATUS_META[status].label}</SelectItem>)}
                </SelectContent>
              </Select>
              {!item.readAt && <Button variant="ghost" size="icon" aria-label="Marcar como leído" title="Marcar como leído"
                onClick={() => void handleMarkRead(item.id)} disabled={busyId === item.id}><MailOpen /></Button>}
              <Button variant="ghost" size="icon" className="ml-auto hover:text-destructive" aria-label="Eliminar petición"
                onClick={() => setPendingDelete(item)} disabled={busyId === item.id}><Trash2 /></Button>
            </>
          )}
          extra={item => item.respuesta && (
            <div className="space-y-2 border-t border-border pt-4">
              <p className="flex items-center gap-1 text-sm font-medium text-success"><ArrowUpRight className="size-4" />
                Respuesta enviada {item.answeredAt && timeAgo(item.answeredAt, now)}
              </p>
              <p className="whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]">{item.respuesta}</p>
            </div>
          )} />
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title={pendingDelete ? `¿Eliminar la petición de ${pendingDelete.name}?` : 'Eliminar petición'}
        description="Esta acción no se puede deshacer. La carta se retirará del muro."
        confirmLabel="Eliminar"
        loading={busyId !== null}
        onConfirm={() => pendingDelete && void handleDelete(pendingDelete.id)}
      />
      <ConfirmDialog
        open={pendingBulkDelete}
        onOpenChange={(open) => !open && setPendingBulkDelete(false)}
        title={`¿Eliminar ${selectedIds.size} petición${selectedIds.size === 1 ? '' : 'es'}?`}
        description="Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        loading={bulkBusy}
        onConfirm={() => {
          setPendingBulkDelete(false);
          void handleBulkDelete();
        }}
      />

      {/* ── Sheet — responder como carta ───────────────────────────────────── */}
      <ConfirmDialog open={discard} onOpenChange={setDiscard} title="¿Descartar los cambios?" description="La respuesta y los cambios sin guardar se perderán."
        confirmLabel="Descartar" onConfirm={() => { setDiscard(false); setEditingRequest(null); }} />
      <Sheet open={editingRequest !== null} onOpenChange={open => !open && closeEditor()}>
        <SheetContent side="right" onOpenAutoFocus={event => { event.preventDefault(); document.getElementById('prayer-reply')?.focus(); }} className="flex w-full flex-col border-border bg-card p-0 sm:max-w-[520px]">
          <SheetHeader className="border-b border-border px-6 py-5 pr-10 text-left">
            <SheetTitle className="flex items-center gap-2 text-base">
              <span className="grid h-7 w-7 place-items-center rounded-md bg-primary/10">
                <Heart className="h-4 w-4 text-primary" />
              </span>
              Responder petición
            </SheetTitle>
            <SheetDescription className="[overflow-wrap:anywhere] text-sm leading-relaxed">
              {editingRequest ? (
                <>
                  Petición de <span className="font-medium text-foreground">{editingRequest.name}</span> · recibida{' '}
                  {timeAgo(editingRequest.createdAt, now)} · {editingRequest.readAt ? 'Leída' : 'Sin leer'}
                </>
              ) : (
                'Edita la petición y deja una respuesta pastoral.'
              )}
            </SheetDescription>
          </SheetHeader>

          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
            <p className="max-h-32 overflow-auto whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]" tabIndex={0}>{formRequest}</p>
            <div className="space-y-1.5">
              <label htmlFor="prayer-reply" className="text-sm font-medium">Respuesta pastoral</label>
              <Textarea id="prayer-reply"
                value={formRespuesta}
                onChange={(e) => setFormRespuesta(e.target.value)}
                rows={5}
                placeholder="Escribe tu respuesta…"
                className="border-border bg-sunken text-sm leading-relaxed focus-visible:ring-primary/20"
              />
              <p className="flex items-start gap-1.5 rounded-lg bg-info/8 px-3 py-2 text-xs leading-relaxed text-muted-foreground ring-1 ring-info/15">
                <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-info" />
                Al guardar una respuesta nueva se enviará una notificación si la persona las tiene activadas.
              </p>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="prayer-status" className="text-sm font-medium">Estado</label>
              <Select value={formEstado} onValueChange={(v) => setFormEstado(v as PrayerStatus)}>
                <SelectTrigger id="prayer-status" className="w-full border-border bg-sunken">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {STATUS_META[s].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <details>
              <summary className="cursor-pointer py-2 text-sm font-medium">Editar nombre y petición</summary>
              <div className="space-y-1.5">
                <label htmlFor="prayer-name" className="text-sm font-medium">Nombre</label>
                <Input id="prayer-name"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Nombre de la persona"
                  className="border-border bg-sunken focus-visible:ring-primary/20"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="prayer-request" className="text-sm font-medium">Petición original</label>
                <Textarea id="prayer-request"
                  value={formRequest}
                  onChange={(e) => setFormRequest(e.target.value)}
                  rows={5}
                  placeholder="Texto de la petición"
                  className="border-border bg-sunken text-[15px] leading-relaxed focus-visible:ring-primary/20"
                />
              </div>
            </details>
          </div>

          <SheetFooter className="border-t border-border px-6 py-4">
            <Button variant="ghost" onClick={closeEditor} className="rounded-full active:scale-[0.97]">
              Cancelar
            </Button>
            <Button
              onClick={() => void handleSaveEdit()}
              disabled={saving || !dirty || !formName.trim() || !formRequest.trim()}
              className="gap-1.5 rounded-full bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.97] transition-transform duration-150"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Guardando…' : formRespuesta.trim() && formRespuesta !== (editingRequest?.respuesta ?? '') ? 'Guardar y notificar' : 'Guardar cambios'}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {total > 0 && (
        <AdminPagination
          page={page}
          totalPages={totalPages}
          onPageChange={setPage}
          label={`${total} peticiones · Página ${page} de ${Math.max(1, totalPages)}`}
        />
      )}
    </div>
  );
}

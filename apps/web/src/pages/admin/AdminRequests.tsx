import { InboxHeader } from '@/components/admin/InboxHeader';
import { usePanelPreference, usePanelSearch } from '@/hooks/usePanelPreference';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/ui-custom/ConfirmDialog';
import { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  MessageSquare,
  XCircle,
  RefreshCw,
  Clock,
  Info,
  Disc3,
  Trash2,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useAdminApi } from '@/hooks/useAdminApi';
import type { AdminSongRequest as SongRequest } from '@radio/types';
import { resolveArtworkUrl } from '@/lib/artwork';

const AZURACAST_URL = import.meta.env.VITE_STATION_URL || 'http://localhost';

function getRequestsErrorMessage(err: unknown): string {
  const status = (err as { response?: { status?: number } })?.response?.status;
  if (status === 500) {
    return 'Las solicitudes no están habilitadas en esta estación o la clave API no tiene permisos suficientes.';
  }
  return 'No se pudo conectar con AzuraCast. Verifica la conexión e inténtalo de nuevo.';
}

// ---- helpers

function formatElapsed(ts: number): string {
  const diff = Math.max(0, Date.now() / 1000 - ts);
  if (diff < 60) return 'ahora mismo';
  if (diff < 3600) return `hace ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `hace ${Math.floor(diff / 3600)} h`;
  return `hace ${Math.floor(diff / 86400)} d`;
}

export default function AdminRequests() {
  const { getPendingRequests, approveRequest } = useAdminApi();
  const shouldReduceMotion = useReducedMotion();

  const [requests, setRequests] = useState<SongRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = usePanelSearch('requests.search');
  const [order, setOrder] = usePanelPreference<'queue' | 'oldest' | 'newest'>('requests.order', 'queue',
    (value): value is 'queue' | 'oldest' | 'newest' => value === 'queue' || value === 'oldest' || value === 'newest');
  const [pending, setPending] = useState<SongRequest | null>(null);
  const [actionId, setActionId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await getPendingRequests().then(
        (data): { ok: true; rows: SongRequest[] } => ({
          ok: true,
          rows: (data as { rows?: SongRequest[] })?.rows ?? [],
        }),
        (err): { ok: false; error: string } => ({
          ok: false,
          error: getRequestsErrorMessage(err),
        })
      );
      if (result.ok) {
        setRequests(result.rows);
        setError(null);
      } else {
        setError(result.error);
      }
    } finally {
      setLoading(false);
    }
  }, [getPendingRequests]);

  const handleRefresh = useCallback(() => {
    setLoading(true);
    setError(null);
    void load();
  }, [load]);

  useEffect(() => {
    void load();
    const interval = setInterval(load, 20000);
    return () => clearInterval(interval);
  }, [load]);

  const handleDeny = async (id: string) => {
    setActionId(id);
    try {
      await approveRequest(id);
      setRequests((prev) => prev.filter((r) => r.id !== id));
      window.dispatchEvent(new Event('panel:inbox'));
      toast.success('Solicitud descartada');
    } catch {
      toast.error('No se pudo descartar la solicitud. Vuelve a intentarlo.');
    } finally {
      setPending(null);
      setActionId(null);
    }
  };

  const visible = requests.filter(({ song }) => [song.title, song.artist].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  if (order !== 'queue') visible.sort((a, b) => order === 'oldest' ? a.timestamp - b.timestamp : b.timestamp - a.timestamp);

  return (
    <div className="space-y-5">
      <InboxHeader title="Solicitudes" description="AzuraCast organiza la cola. Aquí puedes descartar pedidos."
        total={visible.length} loading={loading} refresh={handleRefresh} action={
          <a className="inline-flex min-h-11 items-center text-sm text-primary hover:underline" href={`${AZURACAST_URL}/station/1/requests`} target="_blank" rel="noopener noreferrer">Abrir AzuraCast</a>
        } />
      <div className="flex flex-wrap items-center gap-3">
        <input type="search" aria-label="Buscar canción o artista" placeholder="Buscar canción o artista…" value={query}
          onChange={event => setQuery(event.target.value)} className="min-h-11 min-w-0 flex-[1_1_17rem] rounded-md border border-input bg-sunken px-3 text-sm" />
        <select aria-label="Orden de solicitudes" value={order} onChange={event => setOrder(event.target.value as typeof order)}
          className="min-h-11 max-sm:w-full rounded-md border border-input bg-card px-3 text-sm">
          <option value="queue">Orden de la cola</option><option value="oldest">Más antiguas</option><option value="newest">Más recientes</option>
        </select>
      </div>
      <ConfirmDialog open={!!pending} onOpenChange={open => !open && setPending(null)} title="¿Descartar la solicitud?"
        description={pending?.song.title} loading={!!actionId} confirmLabel="Descartar" onConfirm={() => pending && void handleDeny(pending.id)} />

      {/* ── Lista principal ─────────────────────────────────────────────────── */}
      <Card className="overflow-hidden">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-3">
            <CardTitle className="flex items-center gap-2 text-[13px] font-semibold tracking-tight">
              <span className="grid h-7 w-7 place-items-center rounded-md bg-primary/10">
                <MessageSquare className="h-4 w-4 text-primary" />
              </span>
              Pendientes
              {requests.length > 0 && (
                <Badge variant="secondary" className="rounded-full bg-primary/10 px-2 py-0 font-mono text-xs tabular-nums text-primary">
                  {requests.length}
                </Badge>
              )}
            </CardTitle>
            {!loading && requests.length > 0 && (
              <span className="hidden font-mono text-xs text-faint sm:block">Se actualiza cada 20s</span>
            )}
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          {error ? (
            <div className="rounded-xl border border-destructive/20 bg-destructive/5 px-6 py-10 text-center">
              <span className="mx-auto grid h-10 w-10 place-items-center rounded-full bg-destructive/10">
                <XCircle className="h-5 w-5 text-destructive" />
              </span>
              <p className="mx-auto mt-3 max-w-[36ch] text-sm leading-relaxed text-muted-foreground">{error}</p>
              <Button variant="outline" size="sm" onClick={handleRefresh} className="mt-4 gap-2 active:scale-[0.97]">
                <RefreshCw className="h-3.5 w-3.5" />
                Reintentar
              </Button>
            </div>
          ) : loading && requests.length === 0 ? (
            <div className="space-y-2.5 py-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="flex items-center gap-4 rounded-xl border border-border bg-sunken p-3"
                  style={{ opacity: 1 - i * 0.18 }}
                >
                  <div className="h-12 w-12 shrink-0 animate-pulse rounded-lg bg-border" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-2/3 animate-pulse rounded bg-border" />
                    <div className="h-2.5 w-1/3 animate-pulse rounded bg-border" />
                  </div>
                </div>
              ))}
            </div>
          ) : visible.length === 0 ? (
            <p className="p-4 text-center text-sm text-muted-foreground">
              {query ? 'Sin coincidencias en la cola.' : 'No hay solicitudes pendientes. La cola se actualiza cada 20 segundos.'}
            </p>
          ) : (
            <div className="space-y-2.5">
              <AnimatePresence initial={false} mode="popLayout">
                {visible.map((req) => {
                  const art = resolveArtworkUrl(req.song.art);
                  return (
                  <motion.div
                    key={req.id}
                    layout={!shouldReduceMotion}
                    initial={shouldReduceMotion ? false : { opacity: 0, y: 8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98, y: -6 }}
                    transition={
                      shouldReduceMotion
                        ? { duration: 0.15 }
                        : { type: 'spring', duration: 0.18, bounce: 0.12, delay: 0 }
                    }
                    className="group relative overflow-hidden rounded-xl border border-border bg-sunken transition-colors hover:border-border hover:bg-card focus-within:border-primary/30 focus-within:ring-1 focus-within:ring-primary/20"
                  >
                    {/* Lomo tipo vinilo */}
                    <span
                      aria-hidden
                      className="absolute inset-y-0 left-0 w-[3px] bg-border transition-colors group-hover:bg-primary/60"
                    />
                    {/* Surcos decorativos vert. sutiles al hover */}
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-y-0 left-[3px] w-px bg-[repeating-linear-gradient(to_bottom,transparent_0_3px,hsl(var(--border))_3px_4px)] opacity-0 transition-opacity duration-200 group-hover:opacity-100"
                    />

                    <div className="flex items-center gap-3 py-3 pl-4 pr-2 sm:gap-4 sm:pl-5 sm:pr-3">
                      {/* Carátula / disco */}
                      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-card ring-1 ring-border">
                        {art ? (
                          <img
                            src={art}
                            alt=""
                            className="h-full w-full object-cover"
                            loading="lazy"
                            onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')}
                          />
                        ) : (
                          <span className="grid h-full w-full place-items-center">
                            <Disc3 className="h-5 w-5 text-faint" />
                          </span>
                        )}
                        {/* Brillo vinilo */}
                        <span
                          aria-hidden
                          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_30%_20%,hsl(var(--foreground)/0.08),transparent_55%)]"
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="[overflow-wrap:anywhere] text-sm font-semibold leading-tight tracking-tight">{req.song.title || 'Sin título'}</p>
                        <p className="truncate text-xs text-muted-foreground">{req.song.artist || 'Artista desconocido'}</p>
                        <div className="mt-1 flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded-full bg-card px-2 py-0.5 font-mono text-[11px] tabular-nums text-faint ring-1 ring-border">
                            <Clock className="h-3 w-3" />
                            {new Date(req.timestamp * 1000).toLocaleTimeString('es-CO', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          <span className="hidden font-mono text-[11px] tabular-nums text-faint sm:inline">
                            · {formatElapsed(req.timestamp)}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setPending(req)}
                          disabled={actionId === req.id}
                          aria-label={`Descartar ${req.song.title}`}
                          className="h-8 gap-1.5 rounded-full px-3 text-xs text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-50 transition-[transform,background-color,color] duration-150 ease-out-expo active:scale-[0.97]"
                        >
                          {actionId === req.id ? (
                            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                          <span className="hidden sm:inline">Descartar</span>
                        </Button>
                      </div>
                    </div>
                  </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── Placa informativa ───────────────────────────────────────────────── */}
      <div className="flex items-start gap-3 rounded-xl border border-border bg-card px-4 py-3.5">
        <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-md bg-info/10">
          <Info className="h-4 w-4 text-info" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-medium leading-tight">Cómo funciona la cola</p>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            AzuraCast reproduce las solicitudes aprobadas según la configuración de la playlist. Para habilitar o
            deshabilitar pedidos ve a{' '}
            <a
              href={`${AZURACAST_URL}/station/1/playlists`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-primary underline decoration-primary/30 underline-offset-4 hover:decoration-primary"
            >
              Playlists → Incluir en solicitudes
            </a>
            . Esta vista solo te deja descartar lo que no quieres que suene.
          </p>
        </div>
      </div>

    </div>
  );
}

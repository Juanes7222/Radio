import { useEffect, useState, useCallback, useRef } from 'react';
import { Link } from 'react-router';
import { Ellipsis, Music, RefreshCw, SkipForward, TrendingUp, Settings2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import { usePanelPreference, isStringList } from '@/hooks/usePanelPreference';
import { PendingList, useInboxes } from '@/components/admin/InboxProvider';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import { ConfirmDialog } from '@/components/ui-custom/ConfirmDialog';
import FacebookLiveControl from '@/components/admin/FacebookLiveControl';
import ConnectedListenersCard from '@/components/admin/ConnectedListenersCard';
import ListenerDetailDialog from '@/components/admin/ListenerDetailDialog';
import { useAdminApi } from '@/hooks/useAdminApi';
import { useStationStatus, useTrackTime } from '@/hooks/useStationStatus';
import { formatClock } from '@/lib/format';
import { resolveArtworkUrl } from '@/lib/artwork';
import type { ListenerDetail, ListenerHistoryPoint } from '@radio/types';

const LISTENER_CHART_CONFIG = {
  current: { label: 'Oyentes por muestra', color: 'hsl(var(--primary))' },
  unique: { label: 'Únicos por muestra', color: 'hsl(var(--info))' },
} satisfies ChartConfig;

function PlaybackProgress() {
  const { elapsed, duration, progress } = useTrackTime();
  if (!duration) return null;
  return (
    <div className="mt-5 space-y-2">
      <div className="h-1.5 overflow-hidden rounded-full bg-border">
        <div className="h-full origin-left rounded-full bg-primary motion-safe:transition-transform motion-safe:duration-1000 motion-safe:ease-linear"
          style={{ transform: `scaleX(${progress})` }} />
      </div>
      <div className="flex justify-between font-mono text-xs tabular-nums text-muted-foreground">
        <span>{formatClock(elapsed)}</span><span>{formatClock(duration)}</span>
      </div>
    </div>
  );
}

interface Upcoming { title: string; start_timestamp: number }
function isUpcoming(row: unknown): row is Upcoming {
  return !!row && typeof row === 'object' && 'title' in row && typeof row.title === 'string'
    && 'start_timestamp' in row && typeof row.start_timestamp === 'number';
}

function UpcomingPrograms() {
  const { getSchedule } = useAdminApi();
  const [rows, setRows] = useState<Upcoming[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let disposed = false;
    const update = async () => {
      try {
        const data = await getSchedule();
        if (disposed) return;
        setRows(data.filter(isUpcoming).filter(row => row.start_timestamp > Date.now() / 1000)
          .sort((a, b) => a.start_timestamp - b.start_timestamp).slice(0, 4));
        setFailed(false);
      } catch {
        if (!disposed) setFailed(true);
      }
    };
    void update();
    const timer = setInterval(() => { if (!document.hidden) void update(); }, 60_000);
    return () => { disposed = true; clearInterval(timer); };
  }, [getSchedule]);
  return (
    <Card>
      <CardHeader><CardTitle className="text-base"><Link className="hover:underline" to="/admin/schedule">Próxima programación</Link></CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        {failed ? 'No se pudo leer la programación.' : !rows ? 'Consultando…' : rows.length === 0 ? 'Sin próximos bloques.' :
          rows.map(row => (
            <div key={row.start_timestamp + row.title} className="flex gap-3">
              <span className="shrink-0 font-mono text-xs text-primary">{new Date(row.start_timestamp * 1000).toLocaleString('es-CO', {
                timeZone: 'America/Bogota', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
              })}</span>
              <span className="break-words">{row.title}</span>
            </div>
          ))}
        <p className="text-xs text-faint">Hora de Bogotá</p>
      </CardContent>
    </Card>
  );
}

export default function AdminDashboard() {
  const { user, hasPermission } = useAdminAuth();
  const inboxes = useInboxes();
  const [hidden, setHidden] = usePanelPreference('dashboard.' + user?.role, [], isStringList);
  const widgets = ['Audiencia', 'Conectados', 'Facebook Live'];
  if (hasPermission('schedule')) widgets.push('Programación');
  if (inboxes.length) widgets.push('Pendientes');
  const show = (name: string) => widgets.includes(name) && !hidden.includes(name);
  const sequence = useRef(0);
  const [unavailable, setUnavailable] = useState<string[]>([]);
  const { getListeners, getListenerHistory, skipCurrentTrack, restartStation } = useAdminApi();
  const {
    nowPlaying,
    receivedAt, failed, isOnline, loading: nowPlayingLoading,
    refresh: refreshNowPlaying,
  } = useStationStatus();

  const [listeners, setListeners] = useState<ListenerDetail[]>([]);
  const [history, setHistory] = useState<ListenerHistoryPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [skipLoading, setSkipLoading] = useState(false);
  const [restartLoading, setRestartLoading] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'skip' | 'restart' | null>(null);
  const [selectedListener, setSelectedListener] = useState<ListenerDetail | null>(null);

  const loadData = useCallback(async () => {
    const id = ++sequence.current;
    try {
      const [listData, historyRes] = await Promise.allSettled([
        getListeners(),
        getListenerHistory(24),
      ]);

      if (id !== sequence.current) return;
      const missing = [];
      if (listData.status === 'rejected') missing.push('oyentes conectados');
      if (historyRes.status === 'rejected') missing.push('historial');
      setUnavailable(missing);
      if (listData.status === 'fulfilled') setListeners(listData.value as ListenerDetail[]);
      if (historyRes.status === 'fulfilled') setHistory(historyRes.value.rows);

    } finally {
      if (id === sequence.current) setLoading(false);
    }
  }, [getListeners, getListenerHistory]);

  const handleRefresh = useCallback(() => {
    setLoading(true);
    void refreshNowPlaying();
    void loadData();
  }, [loadData, refreshNowPlaying]);

  useEffect(() => {
    void loadData();
    const interval = setInterval(() => { if (!document.hidden) void loadData(); }, 30000);
    return () => clearInterval(interval);
  }, [loadData]);

  const handleConfirmAction = async () => {
    if (!confirmAction) return;
    const skip = confirmAction === 'skip';
    if (skip && (failed || !isOnline || nowPlaying?.live?.is_live || !nowPlaying?.now_playing?.song)) {
      setConfirmAction(null);
      toast.error('La señal ha cambiado. Revisa la reproducción antes de continuar.');
      return;
    }
    const setBusy = skip ? setSkipLoading : setRestartLoading;
    setBusy(true);
    try {
      if (skip) await skipCurrentTrack();
      else await restartStation();
      toast.success(skip ? 'Salto solicitado' : 'Reinicio solicitado');
      await Promise.all([refreshNowPlaying(), loadData()]);
    } catch {
      toast.error(skip ? 'No se pudo saltar la canción. Verifica la señal.' : 'No se pudo confirmar el reinicio. Comprueba la estación.');
    } finally {
      setBusy(false);
      setConfirmAction(null);
    }
  };

  const song = nowPlaying?.now_playing?.song;
  const dashboardArt = resolveArtworkUrl(song?.art);
  const live = nowPlaying?.live?.is_live;
  const online = isOnline === true;
  const signal = isOnline === false ? 'Estación fuera de línea'
    : failed || isOnline === null ? (loading ? 'Consultando…' : 'Estado sin confirmar')
    : live ? 'En vivo · ' + (nowPlaying?.live?.streamer_name || 'Locutor') : 'Automatización en línea';
  const missing = [failed && 'reproducción', !nowPlayingLoading && isOnline === null && 'señal', ...unavailable]
    .filter((item): item is string => typeof item === 'string');
  const inactive = failed || isOnline === false;
  const secondary = show('Programación') || show('Pendientes') || show('Facebook Live');
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Resumen</h1>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" onClick={handleRefresh} disabled={loading || nowPlayingLoading}>
            <RefreshCw className={loading ? 'animate-spin' : ''} />Actualizar
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Personalizar resumen"><Settings2 /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {widgets.map(name => (
                <DropdownMenuCheckboxItem key={name} checked={show(name)}
                  onCheckedChange={checked => setHidden(items => checked ? items.filter(v => v !== name) : [...items, name])}>
                  {name}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Acciones de la estación"><Ellipsis /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem disabled={restartLoading} onSelect={() => setConfirmAction('restart')}>Reiniciar estación…</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {missing.length > 0 && (
        <p role="status" className="rounded-lg border border-warning/40 bg-warning/5 p-3 text-sm text-warning">
          Datos sin actualizar · {new Intl.ListFormat('es').format(missing)}. Comprueba la conexión y pulsa Actualizar.
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.75fr)_minmax(16rem,1fr)]">
        <section className="min-w-0 rounded-xl border border-border bg-card p-5 sm:p-6" aria-label="Sonando ahora">
          <div className="flex items-center gap-4">
            {dashboardArt ? <img className="size-16 rounded-lg object-cover sm:size-20" alt="" src={dashboardArt} /> :
              <div className="grid size-16 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Music className="size-7" /></div>}
            <div className="min-w-0">
              <p className="text-xs font-medium text-primary">{inactive ? song ? 'Última reproducción conocida' : 'Reproducción no disponible' : 'Sonando ahora'}</p>
              <h2 className="mt-1 break-words text-xl font-semibold leading-tight sm:text-2xl">{song?.title || (nowPlayingLoading ? 'Consultando…' : 'Sin información')}</h2>
              <p className="break-words text-sm text-muted-foreground">{song?.artist}</p>
              {nowPlaying?.now_playing?.is_request && <Badge variant="secondary">Solicitud</Badge>}
            </div>
          </div>
          {!live && !inactive && <PlaybackProgress />}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <span className="min-w-0 flex-1 break-words text-sm text-muted-foreground">
              {!inactive && nowPlaying?.playing_next?.song?.title && <>Sigue · {nowPlaying.playing_next.song.title}</>}
            </span>
            {!live && <Button variant="outline" size="sm" disabled={failed || !song || !online || skipLoading}
              onClick={() => setConfirmAction('skip')}><SkipForward /> Saltar canción</Button>}
          </div>
        </section>
        <section className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-sunken p-5">
          <h2 role="status" className="flex items-center gap-2 font-medium">
            <span className={`size-2.5 rounded-full ${isOnline === false ? 'bg-destructive' : failed || !online ? 'bg-faint' : live ? 'bg-tally animate-tally' : 'bg-success'}`} />
            {signal}
          </h2>
          <dl className="grid grid-cols-2 gap-3">
            <div><dt className="text-sm text-muted-foreground">{inactive ? 'Última muestra' : 'Oyentes ahora'}</dt><dd className="text-3xl font-semibold tabular-nums text-primary">{nowPlaying?.listeners?.current ?? '—'}</dd></div>
            <div><dt className="text-sm text-muted-foreground">{inactive ? 'Únicos' : 'Únicos ahora'}</dt><dd className="text-3xl font-semibold tabular-nums">{nowPlaying?.listeners?.unique ?? '—'}</dd></div>
          </dl>
          <p className="text-xs text-faint">{receivedAt ? 'Reproducción actualizada a las ' + new Date(receivedAt).toLocaleTimeString('es-CO') : 'Esperando datos de reproducción'}</p>
        </section>
      </div>
      <div className={secondary && (show('Audiencia') || show('Conectados')) ? 'grid gap-4 xl:grid-cols-[minmax(0,1.75fr)_minmax(18rem,1fr)]' : 'grid gap-4'}>
        {(show('Audiencia') || show('Conectados')) && <div className="min-w-0 space-y-4">
      {/* Gráfica de oyentes */}
      {show('Audiencia') && (
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2 text-base">
              <TrendingUp className="h-4 w-4 text-primary" />
              Oyentes en las últimas 24 horas
              {history.length > 0 && <Badge variant="secondary">{history.length} muestras</Badge>}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {unavailable.includes('historial') ? <p role="status">Historial no disponible.</p> : history.length === 0 ? (
              <div className="space-y-1 py-10 text-center">
                <p className="text-sm text-muted-foreground">Aún no hay datos de historial.</p>
                <p className="text-xs text-faint">
                  Se toma una muestra cada 5 minutos; la gráfica se poblará automáticamente.
                </p>
              </div>
            ) : (
              <ChartContainer config={LISTENER_CHART_CONFIG} className="aspect-auto h-72 w-full">
                <AreaChart data={history} margin={{ left: 0, right: 0, top: 8, bottom: 0 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis
                    dataKey="recordedAt"
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    minTickGap={32}
                    tickFormatter={(value: string) =>
                      new Date(value).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })
                    }
                  />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={32} />
                  <ChartTooltip
                    cursor={false}
                    content={
                      <ChartTooltipContent
                        labelFormatter={(label) =>
                          new Date(String(label)).toLocaleString('es-CO', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        }
                      />
                    }
                  />
                  <Area
                    isAnimationActive={false}
                    dataKey="unique"
                    type="monotone"
                    fill="var(--color-unique)"
                    fillOpacity={0.12}
                    stroke="var(--color-unique)"
                    strokeWidth={2}
                  />
                  <Area
                    isAnimationActive={false}
                    dataKey="current"
                    type="monotone"
                    fill="var(--color-current)"
                    fillOpacity={0.18}
                    stroke="var(--color-current)"
                    strokeWidth={2}
                  />
                  <ChartLegend content={<ChartLegendContent />} />
                </AreaChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>
      )}
          {show('Conectados') && !unavailable.includes('oyentes conectados') && (
            loading && !listeners.length ? <p role="status">Consultando conexiones…</p>
              : !listeners.length && (nowPlaying?.listeners?.current ?? 0) > 0 ? (
                <section className="space-y-2 rounded-xl border border-border bg-card p-5">
                  <h2 className="font-semibold">Oyentes conectados</h2>
                  <p className="text-sm text-muted-foreground">
                    La estación registra oyentes. Aún no hay detalles de las conexiones.
                  </p>
                </section>
              ) : <ConnectedListenersCard listeners={listeners} onSelectListener={setSelectedListener} />
          )}
        </div>}
        {secondary && <div className="min-w-0 space-y-4">
          {show('Programación') && <UpcomingPrograms />}
          {show('Pendientes') && <section className="rounded-xl border border-border bg-card p-4">
            <h2 className="mb-2 px-2 font-semibold">Pendientes</h2>
            <PendingList />
          </section>}
          {show('Facebook Live') && <FacebookLiveControl />}
        </div>}
      </div>
      {/* Confirmaciones de acciones */}
      <ConfirmDialog
        open={confirmAction !== null}
        onOpenChange={(open) => !open && setConfirmAction(null)}
        title={confirmAction === 'skip' ? '¿Saltar la canción actual?' : '¿Reiniciar la estación?'}
        description={
          confirmAction === 'restart'
            ? 'Los oyentes serán desconectados momentáneamente. El reinicio puede tardar unos segundos.'
            : 'Se reproducirá la siguiente canción de la cola.'
        }
        confirmLabel={confirmAction === 'skip' ? 'Saltar' : 'Reiniciar'}
        loading={skipLoading || restartLoading}
        onConfirm={() => void handleConfirmAction()}
      />

      {/* Detalle de oyente */}
      <ListenerDetailDialog listener={selectedListener} onClose={() => setSelectedListener(null)} />
    </div>
  );
}

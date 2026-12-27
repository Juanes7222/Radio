import { useEffect, useState, useCallback, useMemo } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { CalendarDays, ChevronDown, RefreshCw, Clock, Radio, ListMusic, ExternalLink, Sparkles } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useAdminApi } from '@/hooks/useAdminApi';
import { categoryInk, scheduleLanes, stationMidnight, stationTime } from '@/lib/studioSchedule';
import { usePanelPreference } from '@/hooks/usePanelPreference';
import { SegmentedControl } from '@/components/admin/SegmentedControl';
import { useIsMobile } from '@/hooks/use-mobile';

type ScheduleView = 'list' | 'day' | 'week';

interface ScheduleCategorySummary {
  id: string;
  name: string;
  description: string | null;
  color: string;
  icon: string;
}

interface ScheduleItem {
  id: string | number;
  title: string;
  start_timestamp: number;
  end_timestamp: number;
  start: string;
  end: string;
  type: string;
  category?: ScheduleCategorySummary | null;
  is_streamer?: boolean;
}

const DAY_NAMES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const DAY_FULL = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const HOURS = Array.from({ length: 24 }, (_, i) => i);
const AZURACAST_URL = import.meta.env.VITE_STATION_URL || 'http://localhost';

function getBogotaDayOfWeek(date: Date | number): number {
  const ts = typeof date === 'number' ? date : Math.floor(date.getTime() / 1000);
  const d = new Date(ts * 1000);
  const utcDay = d.getUTCDay();
  const utcHours = d.getUTCHours();
  if (utcHours < 5) return (utcDay - 1 + 7) % 7;
  return utcDay;
}

function formatHourLabel(h: number): string {
  return `${String(h).padStart(2, '0')}:00`;
}

export default function AdminSchedule() {
  const { getSchedule } = useAdminApi();
  const shouldReduceMotion = useReducedMotion();

  const [schedule, setSchedule] = useState<ScheduleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const mobile = useIsMobile();
  const [preference, setView] = usePanelPreference<ScheduleView | null>('schedule.view', null,
    (value): value is ScheduleView => value === 'day' || value === 'list' || value === 'week');
  const view = preference ?? (mobile ? 'day' : 'list');
  const [expanded, setExpanded] = useState(false);
  const hourHeight = expanded ? 88 : 44;
  const showCurrentHour = useCallback((container: HTMLDivElement | null) => {
    if (!container) return;
    const time = Date.now() / 1000;
    container.scrollTop = Math.max(0, (time - stationMidnight(time)) / 3600 * hourHeight - container.clientHeight / 2);
  }, [hourHeight]);
  const [dayOffset, setDayOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now() / 1000);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await getSchedule();
      const rows = Array.isArray(data) ? (data as ScheduleItem[]) : [];
      setSchedule([...rows].sort((a, b) => a.start_timestamp - b.start_timestamp));
      setNow(Date.now() / 1000);
    } catch {
      setError('No se pudo cargar la programación. Verifica que AzuraCast esté disponible.');
    } finally {
      setLoading(false);
    }
  }, [getSchedule]);

  const handleRefresh = useCallback(() => {
    setLoading(true);
    void load();
  }, [load]);

  // Initial fetch plus the clock tick; the `.then` chain is the deliberate
  // choice recorded in docs/frontend-context.md.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    const id = setInterval(() => setNow(Date.now() / 1000), 30000);
    const poll = setInterval(() => { if (!document.hidden) void load(); }, 60_000);
    return () => { clearInterval(id); clearInterval(poll); };
  }, [load]);

  const today = stationMidnight(now);
  const days = Array.from({ length: 7 }, (_, offset) => today + offset * 86400);
  const startDay = days[dayOffset];
  const active = schedule.filter(item => item.start_timestamp <= now && item.end_timestamp > now);
  const next = useMemo(() => view !== 'list'
    ? schedule.filter(item => item.start_timestamp < startDay + 86400 && item.end_timestamp > startDay)
    : schedule.filter(item => item.start_timestamp > now).slice(0, 12), [schedule, now, view, startDay]);
  const weekItems = schedule.filter(item => item.end_timestamp > today && item.start_timestamp < today + 7 * 86400);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Programación</h1>
          <p className="mt-1 text-sm text-muted-foreground">Hora de Bogotá · {stationTime(now)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={handleRefresh} disabled={loading}><RefreshCw />Actualizar</Button>
          <Button asChild variant="ghost" size="sm">
            <a href={`${AZURACAST_URL}/station/1/playlists`} target="_blank" rel="noopener noreferrer"><ExternalLink />AzuraCast</a>
          </Button>
        </div>
      </div>
      <SegmentedControl<ScheduleView> label="Vista de programación" value={view} onChange={setView}
        options={[{ value: 'list', label: 'Lista' }, { value: 'day', label: 'Día' }, { value: 'week', label: 'Semana' }]} />

      {/* En curso */}
      <AnimatePresence>
        {view === 'list' && !error && active.length > 0 && (
          <motion.div initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-2">
            <h2 className="font-mono text-xs font-semibold uppercase tracking-widest text-faint">En curso ahora</h2>
            {active.map((item) => (
              <Card key={item.id} className="overflow-hidden border-primary/30 bg-card shadow-[0_0_0_1px_hsl(var(--primary)/0.15),0_8px_24px_hsl(var(--primary)/0.08)]">
                <CardContent className="p-0">
                  <div className="flex items-stretch">
                    <span className="w-1 shrink-0 bg-primary" aria-hidden />
                    <div className="flex-1 p-4">
                      <ScheduleRow item={item} isActive now={now} />
                    </div>
                    <span className="hidden items-center gap-1.5 self-center rounded-full bg-primary px-3 py-1 font-mono text-xs font-semibold text-primary-foreground sm:inline-flex">
                      <span className="h-1.5 w-1.5 animate-tally rounded-full bg-white" aria-hidden /> En curso
                    </span>
                    <span className="w-4 shrink-0" aria-hidden />
                  </div>
                </CardContent>
              </Card>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {view === 'week' && !error && (
        <Card className="gap-0 overflow-hidden py-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-sunken/40 px-4 py-3 sm:px-5">
            <h2 className="text-sm font-semibold tracking-tight">Próximos siete días</h2>
            <Button variant="outline" size="sm" aria-pressed={expanded} onClick={() => setExpanded(value => !value)}>
              Ampliar horas
            </Button>
            <span className="flex items-center gap-3 font-mono text-xs text-faint">
              <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-primary" aria-hidden /> Playlist</span>
              <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-info" aria-hidden /> Locutor</span>
              <span className="inline-flex items-center gap-1"><span className="h-3 w-0.5 bg-tally" aria-hidden /> Ahora</span>
            </span>
          </div>
          <CardContent className="p-0">
            {loading && schedule.length === 0 ? (
              <div className="p-4"><div className="h-64 animate-pulse rounded-xl bg-sunken" /></div>
            ) : error ? (
              <div className="px-6 py-12 text-center"><p className="text-sm text-muted-foreground">{error}</p></div>
            ) : weekItems.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm text-faint">No hay bloques programados esta semana.</p>
                <p className="mt-1 text-xs text-faint">Crea horarios en AzuraCast → Playlists → Editar → Programación.</p>
              </div>
            ) : (
              <div ref={showCurrentHour} className="max-h-[40dvh] sm:max-h-[55dvh] overflow-auto" tabIndex={0} role="region" aria-label="Programación semanal">
                <div className="min-w-[760px] px-3 pb-6 sm:px-4">
                  {/* Cabecera días */}
                  <div className="sticky top-0 z-20 grid grid-cols-[52px_repeat(7,1fr)] bg-card pb-2">
                    <span className="font-mono text-[11px] uppercase tracking-widest text-faint">Hora</span>
                    {days.map((day, offset) => {
                      const d = DAY_NAMES[getBogotaDayOfWeek(day)];
                      const isSelected = dayOffset === offset;
                      return (
                        <button type="button" key={day} aria-pressed={isSelected} onClick={() => { setDayOffset(offset); }} className={`mx-1 min-h-9 rounded-lg px-1 py-1 text-center hover:underline font-mono text-xs ${isSelected ? 'bg-primary text-primary-foreground font-semibold' : 'text-faint'}`}>{d} {new Date(day * 1000).getUTCDate()}</button>
                      );
                    })}
                  </div>
                  {/* Grilla */}
                  <div className="relative rounded-xl border border-border bg-sunken">
                    {/* líneas horarias */}
                    <div className="grid grid-cols-[52px_repeat(7,1fr)]">
                      <div className="sticky left-0 z-10 divide-y divide-border/50 bg-sunken">
                        {HOURS.map((h) => (
                          <div key={h} style={{ height: hourHeight }} className="border-r border-border/50 pr-2 text-right font-mono text-[10px] tabular-nums text-faint">{h % 2 === 0 ? formatHourLabel(h) : ''}</div>
                        ))}
                      </div>
                      {days.map(day => (
                        <div key={day} className="relative divide-y divide-border/30 border-l border-border/30">
                          {HOURS.map((h) => (
                            <div key={h} style={{ height: hourHeight }} />
                          ))}
                          {/* Bloques del día */}
                          {scheduleLanes(weekItems.filter(it => it.start_timestamp < day + 86400 && it.end_timestamp > day))
                            .map(({ item, lane, lanes }) => {
                              const top = Math.max(0, item.start_timestamp - day) / 3600 * hourHeight;
                              const bottom = Math.min(86400, item.end_timestamp - day) / 3600 * hourHeight;
                              const height = Math.max(1, bottom - top - 1);
                              const catColor = item.category?.color;
                              const bg = catColor ? catColor : item.type === 'streamer' || item.is_streamer ? 'hsl(var(--info))' : 'hsl(var(--primary))';
                              const isNow = item.start_timestamp <= now && item.end_timestamp > now;
                              return (
                                <div
                                  key={`${item.id}-${item.start_timestamp}`}
                                  title={`${item.title} — ${stationTime(item.start_timestamp)} → ${stationTime(item.end_timestamp)}`}
                                  tabIndex={0}
                                  aria-label={`${item.title}, ${stationTime(item.start_timestamp)} a ${stationTime(item.end_timestamp)}`}
                                  className="group absolute flex items-center overflow-hidden rounded px-1 text-xs font-medium leading-tight focus:!left-0 focus:!right-0 focus:z-10 focus:!h-auto focus:min-h-11"
                                  style={{
                                    ...(bottom > 24 * hourHeight - 44
                                      ? { bottom: 24 * hourHeight - bottom }
                                      : { top }),
                                    left: `calc(${lane * 100 / lanes}% + 2px)`,
                                    right: `calc(${(lanes - lane - 1) * 100 / lanes}% + 2px)`,
                                    height,
                                    background: bg,
                                    color: categoryInk(catColor ?? ''),
                                  }}
                                >
                                  <span className={`[overflow-wrap:anywhere] group-focus:line-clamp-none group-focus:whitespace-normal ${
                                    height < 17 ? 'hidden group-focus:block' : height < 36 ? 'block truncate' : 'line-clamp-2'
                                  }`}>
                                    <span className="hidden group-focus:block">{stationTime(item.start_timestamp)} – {stationTime(item.end_timestamp)}</span>
                                    {item.title}
                                  </span>
                                  {isNow && <span className="absolute right-1 top-1 size-1.5 rounded-full bg-current" aria-hidden />}
                                </div>
                              );
                            })}
                          {/* línea ahora si es hoy */}
                          {day === today && (
                            <div
                              className="pointer-events-none absolute left-0 right-0 h-0.5 bg-tally"
                              style={{ top: `${(now - today) / 3600 * hourHeight}px` }}
                              aria-hidden
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                  <p className="mt-4 text-xs text-muted-foreground">Selecciona un día para ver su agenda debajo de la cuadrícula. Los colores indican la categoría del programa.</p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {view !== 'list' && (
        <div className="flex gap-0 sm:gap-1 overflow-x-auto pb-1" role="group" aria-label="Día de programación">
          {days.map((day, offset) => (
            <button type="button" key={day} aria-pressed={offset === dayOffset} onClick={() => setDayOffset(offset)}
              aria-label={new Date(day * 1000).toLocaleDateString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'full' })}
              className="min-h-14 min-w-11 flex-1 rounded-lg text-xs text-muted-foreground hover:bg-accent aria-pressed:bg-primary/10 aria-pressed:text-primary">
              {offset === 0 ? 'Hoy' : DAY_NAMES[getBogotaDayOfWeek(day)]}
              <span className="block text-base font-semibold tabular-nums">{new Date(day * 1000).getUTCDate()}</span>
            </button>
          ))}
        </div>
      )}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-border bg-sunken/40 px-4 py-3 sm:px-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold tracking-tight">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-primary/10"><CalendarDays className="h-4 w-4 text-primary" /></span>
            {view !== 'list' ? new Date(startDay * 1000).toLocaleDateString('es-CO', { timeZone: 'America/Bogota', weekday: 'long', day: 'numeric', month: 'short' }) : 'Próximos eventos'} <Badge variant="outline" className="rounded-full border-border bg-card font-mono text-xs tabular-nums">{next.length}</Badge>
          </h2>
          <span className="hidden font-mono text-xs text-faint sm:block">Actualización cada minuto</span>
        </div>
        <CardContent className="p-0">
          {loading && schedule.length === 0 ? (
            <div className="space-y-2 p-4">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-sunken" style={{ opacity: 1 - i * 0.12 }} />)}</div>
          ) : error ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm text-muted-foreground">{error}</p>
              <Button variant="outline" size="sm" onClick={handleRefresh} className="mt-3 rounded-full gap-1.5 active:scale-[0.97]"><RefreshCw className="h-3.5 w-3.5" />Reintentar</Button>
            </div>
          ) : next.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-sunken ring-1 ring-border"><Sparkles className="h-5 w-5 text-faint" /></span>
              <p className="mt-3 text-sm font-medium">Sin eventos en este período</p>
              <p className="mx-auto mt-1 max-w-[46ch] text-sm leading-relaxed text-muted-foreground">La parrilla viene de AzuraCast. Si está vacía, revisa que las playlists tengan horarios asignados y que las categorías no estén ocultas.</p>
              <Button asChild variant="outline" size="sm" className="mt-4">
                <a href={`${AZURACAST_URL}/station/1/playlists`} target="_blank" rel="noopener noreferrer">
                  <ExternalLink /> Programar en AzuraCast
                </a>
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {next.map((item, i) => (
              <motion.div key={`${item.id}-${item.start_timestamp}`} initial={shouldReduceMotion ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={shouldReduceMotion ? { duration: 0.12 } : { delay: Math.min(i * 0.03, 0.18), duration: 0.24, ease: [0.23, 1, 0.32, 1] as const }} className="p-4 sm:px-5">
                {view === 'list' ? <ScheduleRow item={item} now={now} /> : (
                  <details>
                    <summary className="group flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-md">
                      <ScheduleRow item={item} now={now} />
                      <ChevronDown aria-hidden className="size-4 shrink-0 text-faint group-open:rotate-180" />
                    </summary>
                    <p className="ml-12 mt-2 text-sm text-muted-foreground">
                      {item.type === 'streamer' || item.is_streamer ? 'Locutor' : 'Playlist'} · {Math.ceil((item.end_timestamp - item.start_timestamp) / 60)} min · Hora de Bogotá
                    </p>
                  </details>
                )}
              </motion.div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function ScheduleRow({ item, isActive, now }: { item: ScheduleItem; isActive?: boolean; now?: number }) {
  const Icon = item.type === 'streamer' || item.is_streamer ? Radio : ListMusic;
  const cat = item.category;
  const accent = cat?.color ?? (item.type === 'streamer' || item.is_streamer ? 'hsl(var(--info))' : undefined);
  const isNow = now !== undefined && item.start_timestamp <= now && item.end_timestamp > now;
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl ring-1" style={{ background: accent ? `${accent}18` : isActive ? 'hsl(var(--primary) / 0.10)' : 'hsl(var(--muted))', color: accent ?? (isActive ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))'), borderColor: accent ? `${accent}30` : 'hsl(var(--border))' }}>
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="[overflow-wrap:anywhere] text-sm font-semibold tracking-tight">{item.title}</p>
          {isNow && <Badge className="rounded-full bg-tally px-2 py-0 text-xs font-semibold text-white">En curso</Badge>}
          {cat && (
            <span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium" style={{ background: cat.color, color: categoryInk(cat.color), borderColor: `${cat.color}25` }}>
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: cat.color }} aria-hidden />
              {cat.name}
            </span>
          )}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums text-faint">
          <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />{stationTime(item.start_timestamp)} → {stationTime(item.end_timestamp)}</span>
          <span className="hidden h-1 w-1 rounded-full bg-border sm:block" aria-hidden />
          <span className="capitalize">{DAY_FULL[getBogotaDayOfWeek(new Date(item.start_timestamp * 1000))]}</span>
        </div>
      </div>
      <Badge variant="outline" className="hidden shrink-0 rounded-full border-border bg-card font-mono text-xs sm:inline-flex">
        {item.type === 'streamer' || item.is_streamer ? 'DJ' : 'Playlist'}
      </Badge>
      {isActive && <span className="hidden h-2 w-2 animate-pulse rounded-full bg-tally sm:block" aria-hidden />}
    </div>
  );
}

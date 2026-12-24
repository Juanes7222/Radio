import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Clock,
  Radio,
  Mic2,
  Music2,
  Book,
  Flag,
  Bell,
  Heart,
  Newspaper,
  Sparkles,
  User,
  Star,
  MessageSquare,
  LayoutGrid,
  ListFilter,
  Clock3,
  ChevronRight,
  ChevronDown,
  ChevronsUpDown,
  type LucideIcon,
} from 'lucide-react';
import { fetchSchedule, fetchScheduleCategories } from '@radio/api';
import { agendaForToday, airingKey, localMidnight, nextScheduledDay, scheduleForDay } from '@/lib/scheduleGuide';
import { API_BASE_URL } from '@/config';
import { ServiceNotice } from '@/components/layout/ServiceNotice';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { fetchTodayReading } from '@/lib/bible';
import { formatChapters } from '@/lib/format';
import type { BibleReadingToday, ScheduleItem, ScheduleCategorySummary } from '@radio/types';

const VIEWS = [
  { id: 'agenda', label: 'Agenda', icon: Clock3 },
  { id: 'categories', label: 'Categorías', icon: LayoutGrid },
] as const;

type ViewMode = typeof VIEWS[number]['id'];

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  music: Music2,
  mic: Mic2,
  radio: Radio,
  book: Book,
  flag: Flag,
  bell: Bell,
  heart: Heart,
  news: Newspaper,
  sparkles: Sparkles,
  user: User,
  star: Star,
  message: MessageSquare,
};

const DEFAULT_ICON: LucideIcon = Radio;

const NEUTRAL_ACCENT = {
  dot: 'hsl(var(--accent-neutral))',
  glow: 'hsl(var(--accent-neutral) / 0.18)',
};

function getAccent(category: ScheduleCategorySummary | null | undefined) {
  if (category) {
    return { dot: category.color, glow: `${category.color}2e` };
  }
  return NEUTRAL_ACCENT;
}

function CategoryIcon({
  category,
  className,
}: {
  category: ScheduleCategorySummary | null | undefined;
  className?: string;
}) {
  const Icon = category ? (CATEGORY_ICONS[category.icon] ?? DEFAULT_ICON) : Music2;
  return <Icon className={className} />;
}

const clock = new Intl.DateTimeFormat('es-CO', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const fullDate = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
const weekday = new Intl.DateTimeFormat('es-CO', { weekday: 'short' });

function formatScheduleTime(timestamp: number): string {
  return clock.format(timestamp * 1000);
}

function timeRange(item: ScheduleItem): string {
  const start = formatScheduleTime(item.start_timestamp);
  const end = formatScheduleTime(item.end_timestamp);
  const crossesDay = localMidnight(item.start_timestamp) !== localMidnight(item.end_timestamp);
  return crossesDay ? `${start} – ${end} del ${fullDate.format(item.end_timestamp * 1000)}` : `${start} – ${end}`;
}

interface RowProps {
  program: ScheduleItem;
  onSelect: (program: ScheduleItem) => void;
  highlight?: 'Previsto ahora' | 'A continuación';
  now: number;
  grouped?: boolean;
  day: number;
}

function ProgramRow({ program, onSelect, highlight, day, now, grouped }: RowProps) {
  const current = highlight === 'Previsto ahora';
  const duration = program.end_timestamp - program.start_timestamp;
  const elapsed = current ? now - program.start_timestamp : 0;
  const remaining = Math.ceil((duration - elapsed) / 60);
  const endsLater = localMidnight(program.end_timestamp) > day;

  return (
    <button
      type="button"
      onClick={() => onSelect(program)}
      className="schedule-row group flex w-full items-stretch gap-3 text-left focus-visible:outline-ring sm:gap-6"
    >
      <span className="flex w-12 shrink-0 flex-col items-end justify-center gap-1 tabular-nums sm:w-20">
        <span className={`text-base font-semibold sm:text-xl ${current ? 'text-primary' : ''}`}>
          {formatScheduleTime(program.start_timestamp)}
        </span>
        <span className="text-sm text-muted-foreground">
          {formatScheduleTime(program.end_timestamp)}{endsLater && <sup aria-label="del día siguiente">+1</sup>}
        </span>
      </span>
      <span className="schedule-marker" data-current={current} aria-hidden />
      <span className="flex min-w-0 flex-1 items-center gap-3 border-b border-border/60 py-5 sm:gap-6">
        <span className="flex min-w-0 flex-1 flex-col gap-1.5 [overflow-wrap:anywhere] sm:flex-row sm:items-center sm:justify-between sm:gap-5">
          <span className="min-w-0 flex-1">
            {highlight && (
              <span className={`mb-1 block text-xs font-semibold uppercase tracking-widest ${current ? 'text-primary' : 'text-muted-foreground'}`}>
                {highlight}
              </span>
            )}
            <span className={`block leading-tight tracking-tight transition-colors group-hover:text-primary ${
              current ? 'font-display text-3xl sm:text-4xl' : 'text-lg font-semibold sm:text-xl'
            }`}>
              {program.title.trim() || 'Espacio sin nombre'}
            </span>
            {program.start_timestamp < day && <span className="block text-sm text-muted-foreground">Desde el día anterior</span>}
            {current && (
              <span className="mt-3 flex max-w-xs flex-wrap items-center gap-x-3 gap-y-1">
                <span aria-hidden className="h-1 min-w-16 flex-1 overflow-hidden rounded-full bg-border">
                  <span className="block h-full rounded-full bg-primary" style={{ width: `${100 * elapsed / duration}%` }} />
                </span>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {remaining === 1 ? 'Último minuto' : `${remaining} min restantes`}
                </span>
              </span>
            )}
          </span>
          {grouped ? (
            program.type === 'streamer' && <span className="text-sm text-muted-foreground">Directo programado</span>
          ) : (
            <span className="flex items-center gap-2 text-sm text-muted-foreground sm:w-44">
              <CategoryIcon category={program.category} className="size-4 shrink-0" />
              <span>
                {program.category?.name ?? 'Otros programas'}
                {program.type === 'streamer' && <span className="block">Directo programado</span>}
              </span>
            </span>
          )}
        </span>
        <ChevronRight className="size-5 shrink-0 text-muted-foreground group-hover:text-primary" aria-hidden />
      </span>
    </button>
  );
}

interface AgendaProps {
  items: ScheduleItem[];
  day: number;
  now: number;
  onSelect: RowProps['onSelect'];
}

function Agenda({ items, day, now, onSelect }: AgendaProps) {
  const [showEarlier, setShowEarlier] = useState(false);
  const isToday = day === localMidnight(now);
  const { earlier, current, next, later } = agendaForToday(items, now);
  const periods = new Map<string, ScheduleItem[]>();
  for (const item of isToday ? [] : items) {
    const hour = new Date(item.start_timestamp * 1000).getHours();
    const period = item.start_timestamp < day ? 'Desde el día anterior'
      : ['Madrugada', 'Mañana', 'Tarde', 'Noche'][Math.floor(hour / 6)];
    const group = periods.get(period) ?? [];
    group.push(item);
    periods.set(period, group);
  }

  const row = (program: ScheduleItem, highlight?: RowProps['highlight']) => (
    <ProgramRow key={airingKey(program)} day={day} now={now} program={program} onSelect={onSelect} highlight={highlight} />
  );

  return (
    <>
      {isToday && earlier.length > 0 && (
        <div className="mt-1">
          <button type="button" aria-expanded={showEarlier} onClick={() => setShowEarlier(!showEarlier)}
            className="flex items-center gap-2 text-sm font-medium text-primary hover:underline">
            {showEarlier ? 'Ocultar horarios anteriores' : `Ver horarios anteriores (${earlier.length})`}
            <ChevronDown className={`size-4 ${showEarlier ? 'rotate-180' : ''}`} aria-hidden />
          </button>
          {showEarlier && <div className="opacity-90">{earlier.map(item => row(item))}</div>}
        </div>
      )}
      {isToday && (
        <div>
          {current.map(item => row(item, 'Previsto ahora'))}
          {next && row(next, 'A continuación')}
          {later.map(item => row(item))}
        </div>
      )}
      {[...periods].map(([period, programs]) => (
        <section key={period} className="mt-6">
          <h3 className="border-b border-border pb-2 text-lg font-semibold">{period}</h3>
          <div>{programs.map(item => row(item))}</div>
        </section>
      ))}
    </>
  );
}

interface ScheduleSection {
  category: ScheduleCategorySummary | null;
  items: ScheduleItem[];
}

function ScheduleSection({
  section,
  day,
  now,
  collapsed,
  onToggle,
  onSelect,
}: {
  section: ScheduleSection;
  day: number;
  now: number;
  collapsed: boolean;
  onToggle: () => void;
  onSelect: (program: ScheduleItem) => void;
}) {
  const accent = getAccent(section.category);

  return (
    <div className="mb-7 last:mb-0">
      <button
        onClick={onToggle}
        aria-expanded={!collapsed}
        className="w-full flex items-center gap-2.5 mb-3 outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
      >
        <span
          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
          style={{ background: accent.glow, color: accent.dot }}
        >
          <CategoryIcon category={section.category} className="w-4 h-4" />
        </span>
        <span className="min-w-0 text-left">
          <span className="block font-semibold text-sm leading-tight truncate">
            {section.category ? section.category.name : 'Otros programas'}
          </span>
          <span className="block text-[11px] text-muted-foreground">
            {section.items.length} horario{section.items.length !== 1 ? 's' : ''}
          </span>
        </span>
        <span className="flex-1 h-px mx-1 bg-border" />
        <motion.span
          animate={{ rotate: collapsed ? 0 : 180 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="text-muted-foreground shrink-0"
        >
          <ChevronDown className="w-4 h-4" aria-hidden />
        </motion.span>
      </button>

      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          >
            {section.items.map((program) => (
              <ProgramRow
                key={airingKey(program)}
                program={program}
                day={day}
                grouped
                now={now}
                highlight={program.start_timestamp <= now && now < program.end_timestamp ? 'Previsto ahora' : undefined}
                onSelect={onSelect}
              />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function ProgramacionPage() {
  const [schedule, setSchedule] = useState<ScheduleItem[]>([]);
  const [categories, setCategories] = useState<ScheduleCategorySummary[]>([]);
  const [reading, setReading] = useState<BibleReadingToday['reading']>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selectedProgram, setSelectedProgram] = useState<ScheduleItem | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('agenda');
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(new Set());

  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const today = localMidnight(now);
  const days = Array.from({ length: 7 }, (_, offset) => localMidnight(today, offset));
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const day = selectedDay !== null && days.includes(selectedDay) ? selectedDay : today;

  useEffect(() => {
    const sync = () => setNow(Math.floor(Date.now() / 1000));
    const timer = window.setInterval(sync, 30_000);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  useEffect(() => {
    let active = true;
    async function loadSchedule() {
      try {
        const [data, categoryData, readingData] = await Promise.all([
          fetchSchedule(API_BASE_URL),
          fetchScheduleCategories(API_BASE_URL),
          // The reading is a bonus on this page: the grid matters more, so a
          // failure leaves the page without it instead of without the grid.
          fetchTodayReading().catch(() => ({ reading: null })),
        ]);
        if (!active) return;
        setFailed(data === null);
        if (data) setSchedule(data);
        if (categoryData) setCategories(categoryData);
        if (readingData) setReading(readingData.reading ?? null);
      } catch {
        if (active) setFailed(true);
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadSchedule();
    return () => { active = false; };
  }, [attempt, today]);

  const filteredCategory = categories.find(c => c.id === selectedCategoryId);
  const categoryId = filteredCategory?.id ?? null;
  const dayPrograms = useMemo(() => scheduleForDay(schedule, day, categoryId), [schedule, day, categoryId]);
  const finished = viewMode === 'agenda' && day === today && dayPrograms.every(item => item.end_timestamp <= now);
  const upcomingDay = finished ? nextScheduledDay(schedule, days.slice(1), categoryId) : undefined;

  const sections = useMemo<ScheduleSection[]>(() => {
    const groups = new Map<string, ScheduleSection>();
    for (const item of dayPrograms) {
      const key = item.category?.id ?? '__none__';
      const existing = groups.get(key);
      if (existing) {
        existing.items.push(item);
      } else {
        groups.set(key, { category: item.category ?? null, items: [item] });
      }
    }

    return [...groups.values()].sort((a, b) => {
      const indexOf = (category: ScheduleCategorySummary | null) => {
        if (!category) return categories.length;
        const idx = categories.findIndex(c => c.id === category.id);
        return idx === -1 ? categories.length : idx;
      };
      return indexOf(a.category) - indexOf(b.category);
    });
  }, [dayPrograms, categories]);


  const sectionKeys = sections.map((section) => section.category?.id ?? '__none__');
  const allSectionsCollapsed =
    sectionKeys.length > 0 && sectionKeys.every((key) => collapsedSections.has(key));

  const toggleSection = (key: string) => {
    setCollapsedSections((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const toggleAllSections = () => {
    setCollapsedSections(allSectionsCollapsed ? new Set() : new Set(sectionKeys));
  };

  return (
    <main className="mx-auto max-w-4xl px-4 py-7 sm:px-6 sm:py-10">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
        <h1 className="fluid-title">Programación</h1>
        <Link to="/lectura-de-hoy" className="flex min-h-11 min-w-0 items-center gap-3 text-sm text-primary hover:underline">
          <Book className="size-5 shrink-0" aria-hidden />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <span className="font-medium">Lectura de hoy</span>
            {reading && reading.chapters.length > 0 && (
              <span className="ml-2 text-foreground sm:ml-0 sm:block sm:text-base">{formatChapters(reading.chapters)}</span>
            )}
          </span>
          <ChevronRight className="size-4 shrink-0" aria-hidden />
        </Link>
      </header>
      <div role="group" aria-label="Seleccionar día" className="schedule-week">
        {days.map(date => (
          <button key={date} type="button" aria-pressed={date === day}
            aria-label={`${date === today ? 'Hoy, ' : ''}${fullDate.format(date * 1000)}`}
            onClick={() => setSelectedDay(date)}
            className="flex min-h-16 flex-col items-center justify-center gap-1 border-b-2 border-transparent text-muted-foreground transition-colors hover:text-foreground aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary">
            <span className="text-xs font-medium capitalize">
              {date === today ? 'Hoy' : weekday.format(date * 1000).replace('.', '')}
            </span>
            <span className="text-xl font-semibold leading-none tabular-nums sm:text-2xl">
              {String(new Date(date * 1000).getDate()).padStart(2, '0')}
            </span>
          </button>
        ))}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold tracking-tight first-letter:uppercase sm:text-2xl" aria-live="polite">
          {day === today ? 'Hoy, ' : ''}{fullDate.format(day * 1000)}
        </h2>
        {day !== today && (
          <button type="button" className="px-2 text-sm font-semibold text-primary hover:underline"
            onClick={() => setSelectedDay(null)}>Ir a hoy</button>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 border-b border-border">
        <div role="group" aria-label="Vista de programación" className="flex flex-wrap items-center gap-x-4 sm:gap-x-7">
          {VIEWS.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" aria-pressed={viewMode === id} onClick={() => setViewMode(id)}
              className="flex items-center justify-center gap-2 border-b-2 border-transparent text-sm font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:border-primary aria-pressed:font-semibold aria-pressed:text-primary">
              <Icon className="size-4" aria-hidden />{label}
            </button>
          ))}
        </div>
        {categories.length > 0 && (
          <label className="relative flex min-h-11 min-w-0 max-w-full cursor-pointer items-center gap-2 rounded-md text-sm text-muted-foreground hover:text-foreground focus-within:ring-2 focus-within:ring-ring">
            <ListFilter className="size-4 shrink-0" aria-hidden />
            <span className="max-w-48 truncate">{filteredCategory?.name ?? 'Filtrar'}</span>
            <ChevronDown className="size-4 shrink-0" aria-hidden />
            <select aria-label="Filtrar por tipo de programa" value={filteredCategory?.id ?? ''}
              onChange={event => setSelectedCategoryId(event.target.value || null)}
              className="absolute inset-0 size-full cursor-pointer text-base opacity-0">
              <option value="">Todas las categorías</option>
              {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </label>
        )}
      </div>

      {failed ? (
        <ServiceNotice state={loading ? 'checking' : 'unavailable'}
          message={loading ? 'Consultando la programación…' : 'No pudimos cargar la programación.'}
          action={loading ? undefined : { label: 'Volver a intentar', run: () => {
            setLoading(true);
            setAttempt(value => value + 1);
          } }}
        />
      ) : loading ? (
        <div role="status" className="mt-4 space-y-3">
          <span className="sr-only">Consultando la programación</span>
          {[0, 1, 2].map(index => <div key={index} className="h-20 animate-pulse rounded-xl bg-muted" />)}
        </div>
      ) : finished ? (
        <div className="mt-6">
          <p role="status" className="text-muted-foreground">
            {filteredCategory ? `No quedan horarios de «${filteredCategory.name}» para hoy.` : 'No quedan más programas para hoy.'}
          </p>
          {upcomingDay && (
            <button type="button" className="flex items-center gap-2 text-left font-medium text-primary hover:underline"
              onClick={() => setSelectedDay(upcomingDay)}>
              Ver programación del {fullDate.format(upcomingDay * 1000)}
              <ChevronRight className="size-4 shrink-0" aria-hidden />
            </button>
          )}
          {filteredCategory && <button type="button" onClick={() => setSelectedCategoryId(null)}
            className="block text-sm font-medium text-primary hover:underline">Ver todas las categorías</button>}
          {dayPrograms.length > 0 && (
            <Agenda key={categoryId} items={dayPrograms} day={day} now={now} onSelect={setSelectedProgram} />
          )}
        </div>
      ) : dayPrograms.length === 0 ? (
        <div className="border-y border-border py-10 text-center" role="status">
          <h3 className="font-semibold">Sin espacios programados</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            {filteredCategory ? `No hay horarios de «${filteredCategory.name}» para este día.` : 'La guía disponible no tiene emisiones para este día.'}
          </p>
          {filteredCategory && <button type="button" onClick={() => setSelectedCategoryId(null)}
            className="mt-2 text-sm font-medium text-primary hover:underline">Ver todas las categorías</button>}
        </div>
      ) : viewMode === 'agenda' ? (
        <Agenda key={`${day}-${categoryId}`} items={dayPrograms} day={day} now={now} onSelect={setSelectedProgram} />
      ) : (
        <>
          {sections.length > 1 && (
            <button type="button" onClick={toggleAllSections} className="mb-2 flex items-center gap-2 text-sm font-medium text-primary">
              <ChevronsUpDown className="size-4" aria-hidden />
              {allSectionsCollapsed ? 'Expandir todo' : 'Contraer todo'}
            </button>
          )}
          {sections.map(section => {
            const key = section.category?.id ?? '__none__';
            return (
              <ScheduleSection key={key} section={section} day={day} now={now} collapsed={collapsedSections.has(key)}
                onToggle={() => toggleSection(key)} onSelect={setSelectedProgram} />
            );
          })}
        </>
      )}

      {/* Program Detail Dialog */}
      <Dialog open={!!selectedProgram} onOpenChange={() => setSelectedProgram(null)}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto [overflow-wrap:anywhere] sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="pr-8 text-left leading-snug">{selectedProgram?.title.trim() || 'Espacio sin nombre'}</DialogTitle>
            <DialogDescription asChild>
              {selectedProgram && (
                <div className="mt-2 space-y-3 text-left">
                  {selectedProgram.category && (
                    <div className="flex items-center gap-2">
                      <CategoryIcon
                        category={selectedProgram.category}
                        className="w-4 h-4"
                      />
                      <span
                        className="text-sm font-medium text-primary"
                      >
                        {selectedProgram.category.name}
                      </span>
                    </div>
                  )}
                  {selectedProgram.category?.description && (
                    <p className="text-sm text-muted-foreground">
                      {selectedProgram.category.description}
                    </p>
                  )}
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 opacity-60" />
                    <span className="text-sm">
                      {fullDate.format(selectedProgram.start_timestamp * 1000)} · {timeRange(selectedProgram)}
                    </span>
                  </div>
                  {selectedProgram.slots && selectedProgram.slots > 1 && (
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 opacity-60" />
                      <span className="text-sm">
                        Programado en {selectedProgram.slots} bloques consecutivos
                      </span>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    {selectedProgram.type === 'streamer' ? (
                      <>
                        <Mic2 className="w-4 h-4 opacity-60" />
                        <span className="text-sm">Directo programado</span>
                      </>
                    ) : (
                      <>
                        <Music2 className="w-4 h-4 opacity-60" />
                        <span className="text-sm">Programa automático</span>
                      </>
                    )}
                  </div>
                </div>
              )}
            </DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    </main>
  );
}

export default ProgramacionPage;

import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  Server,
  Radio,
  Globe,
  Database,
  Cpu,
  Mic2,
  Search,
  Download,
  Pause,
  Play,
  X,
  Copy,
  Check,
  Layers,
  Activity,
  Terminal,
  Trash2,
  ArrowUpDown,
  Filter,
  Eye,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { useAdminApi } from "@/hooks/useAdminApi";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { API_BASE_URL } from "@/config";

/* ── Types ─────────────────────────────────────────────────────── */

type LogLevel = "debug" | "info" | "warn" | "error" | "fatal";
type SourceId = "server" | "azuracast" | "nginx" | "postgres" | "worker" | "locutor" | "all";

interface LogSourceMeta {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  health: string;
  lastAt: string | null;
  lastLevel: string | null;
  counts: Record<string, number>;
  total: number;
}

interface LogRow {
  id: string;
  ts: string;
  level: LogLevel;
  source: SourceId;
  msg: string;
  meta?: Record<string, unknown>;
}

interface HistogramPoint {
  ts: string;
  count: number;
  errors: number;
}

/* ── Config ────────────────────────────────────────────────────── */

const SOURCE_ICONS: Record<string, LucideIcon> = {
  server: Server,
  azuracast: Radio,
  nginx: Globe,
  postgres: Database,
  worker: Cpu,
  locutor: Mic2,
  all: Layers,
};

const SOURCE_DOT: Record<string, string> = {
  server: "bg-primary",
  azuracast: "bg-info",
  nginx: "bg-success",
  postgres: "bg-warning",
  worker: "bg-faint",
  locutor: "bg-destructive",
};

const LEVEL_CFG: Record<LogLevel, { label: string; cls: string; dot: string }> = {
  debug: { label: "DEBUG", cls: "border-border bg-sunken text-faint", dot: "bg-faint" },
  info: { label: "INFO", cls: "border-info/20 bg-info/10 text-info", dot: "bg-info" },
  warn: { label: "WARN", cls: "border-warning/20 bg-warning/10 text-warning", dot: "bg-warning" },
  error: { label: "ERROR", cls: "border-destructive/25 bg-destructive/10 text-destructive", dot: "bg-destructive" },
  fatal: { label: "FATAL", cls: "border-destructive/40 bg-destructive text-destructive-foreground ring-1 ring-destructive/30", dot: "bg-destructive-foreground" },
};

const LEVEL_ORDER: (LogLevel | "all")[] = ["all", "debug", "info", "warn", "error", "fatal"];

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }) + "." + String(d.getMilliseconds()).padStart(3, "0");
  } catch {
    return iso;
  }
}
function timeAgo(iso: string | null): string {
  if (!iso) return "—";
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 60_000) return "ahora";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h`;
  return `${Math.floor(diff / 86_400_000)}d`;
}

function levelDot(level: string | null): string {
  if (level === "error" || level === "fatal") return "bg-destructive";
  if (level === "warn") return "bg-warning";
  if (level === "info") return "bg-info";
  return "bg-faint";
}

/* ── Main ─────────────────────────────────────────────────────── */

export default function AdminLogs() {
  const { getLogSources, getLogs, getLogsTail } = useAdminApi();
  const { token } = useAdminAuth();
  const shouldReduceMotion = useReducedMotion();

  const [sourceState, setSourceState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const sourceSequence = useRef(0);
  const [sources, setSources] = useState<LogSourceMeta[]>([]);
  const [activeSource, setActiveSource] = useState<SourceId>("all");
  const [level, setLevel] = useState<LogLevel | "all">("all");
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [order, setOrder] = useState<"desc" | "asc">("desc");
  const [rows, setRows] = useState<LogRow[]>([]);
  const [hist, setHist] = useState<HistogramPoint[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const logSequence = useRef(0);
  const [logFailed, setLogFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [live, setLive] = useState(true);
  const [selected, setSelected] = useState<LogRow | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const viewportRef = useRef<HTMLDivElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable], [role="combobox"]')) return;
      if (document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]')) return;
      if (event.key === '/') searchField.current?.focus();
      else if (event.key.toLowerCase() === 'l') setLive(value => !value);
      else return;
      event.preventDefault();
    }
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, []);
  const followRef = useRef(live && order === "desc");
  // Mirrored in an effect rather than during render: a ref written while
  // rendering is a side effect React may discard or double-apply. Declared
  // before the loading effects so they already read the current value.
  useEffect(() => {
    followRef.current = live && order === "desc";
  }, [live, order]);

  // Newest timestamp seen for the current filter set. It drives `since` in
  // live polling/SSE so the live effect never depends on `rows`: depending
  // on rows recreated the interval on every batch, amplifying requests.
  const latestTsRef = useRef<string | null>(null);
  const tailInflightRef = useRef(false);

  // Reset the live cursor when filters change; loadLogs sets it again
  // from the fresh page once it arrives.
  useEffect(() => {
    latestTsRef.current = null;
  }, [activeSource, level, search, order]);

  const activeMeta = useMemo(() => sources.find((s) => s.id === activeSource) ?? null, [sources, activeSource]);

  const loadSources = useCallback(async () => {
    const id = ++sourceSequence.current;
    try {
      const res = await getLogSources();
      if (id !== sourceSequence.current) return;
      setSourceState('ready');
      setSources(res.sources as LogSourceMeta[]);
    } catch {
      if (id === sourceSequence.current) setSourceState('failed');
    }
  }, [getLogSources]);

  const loadLogs = useCallback(
    async (opts: { cursor?: string; append?: boolean } = {}) => {
      const id = ++logSequence.current;
      const isMore = Boolean(opts.cursor);
      if (isMore) setLoadingMore(true);
      else setLoading(true);
      try {
        const res = await getLogs({
          source: activeSource,
          level,
          search: search || undefined,
          limit: 160,
          cursor: opts.cursor,
          order,
        });
        if (logSequence.current !== id) return;
        setLogFailed(false);
        const incoming = res.rows as LogRow[];
        setRows((prev) => (opts.append ? [...prev, ...incoming] : incoming));
        // Appends only add older rows, so the live cursor only moves on replace.
        if (!opts.append) {
          const newest = order === "desc" ? incoming[0] : incoming[incoming.length - 1];
          latestTsRef.current = newest?.ts ?? null;
        }
        setHist(res.histogram as HistogramPoint[]);
        setNextCursor(res.nextCursor);
        if (!opts.append && followRef.current) {
          requestAnimationFrame(() => {
            if (viewportRef.current) viewportRef.current.scrollTop = 0;
          });
        }
      } catch {
        if (logSequence.current !== id) return;
        if (isMore) toast.error("No se pudieron cargar más registros.");
        else setLogFailed(true);
      } finally {
        if (logSequence.current === id) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    }, [getLogs, activeSource, level, search, order]);

  // initial + when filters change
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadSources();
  }, [loadSources]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadLogs();
  }, [loadLogs]);

  // polling for sources health every 15s, paused when tab hidden
  useEffect(() => {
    const id = setInterval(() => {
      if (document.hidden) return;
      void loadSources();
    }, 15_000);
    return () => clearInterval(id);
  }, [loadSources]);

  // LIVE: SSE streaming para source concreto, polling para "all".
  // Una sola suscripcion estable por filtro: el cursor vivo esta en
  // latestTsRef, nunca en `rows`, para no recrear el intervalo con cada lote.
  useEffect(() => {
    if (!live || order !== "desc") return;

    // "all" no tiene SSE (fan-out complejo) -> polling cada 5s
    if (activeSource === "all") {
      let alive = true;
      const tick = async () => {
        if (!alive || document.hidden || tailInflightRef.current) return;
        tailInflightRef.current = true;
        try {
          const since = latestTsRef.current ?? new Date(Date.now() - 30_000).toISOString();
          const res = await getLogsTail({ source: activeSource, since, limit: 80 });
          const incoming = (res.rows as LogRow[]).filter((r) => {
            if (level !== "all" && r.level !== level) return false;
            if (search && !r.msg.toLowerCase().includes(search.toLowerCase())) return false;
            return true;
          });
          if (incoming.length > 0 && alive) {
            setRows((prev) => {
              const ids = new Set(prev.map((p) => p.id));
              const uniq = incoming.filter((r) => !ids.has(r.id));
              if (uniq.length === 0) return prev;
              return [...uniq.reverse(), ...prev].slice(0, 600);
            });
            const newest = incoming.reduce((a, b) => (new Date(a.ts).getTime() > new Date(b.ts).getTime() ? a : b));
            if (!latestTsRef.current || new Date(newest.ts).getTime() > new Date(latestTsRef.current).getTime()) {
              latestTsRef.current = newest.ts;
            }
            if (followRef.current && viewportRef.current && viewportRef.current.scrollTop < 40) viewportRef.current.scrollTop = 0;
          }
        } catch {
          // silent: el siguiente tick reintenta
        } finally {
          tailInflightRef.current = false;
        }
      };
      const id = setInterval(tick, 5000);
      return () => { alive = false; clearInterval(id); };
    }

    // SSE para source concreto: fetch + ReadableStream (permite Authorization header)
    if (!token) return;
    const controller = new AbortController();
    let alive = true;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const startSSE = async () => {
      if (!alive || controller.signal.aborted) return;
      try {
        const since = latestTsRef.current ?? new Date(Date.now() - 5 * 60_000).toISOString();
        const url = `${API_BASE_URL}/admin-api/logs/stream?source=${encodeURIComponent(activeSource)}&since=${encodeURIComponent(since)}&tail=60`;
        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${token}`, Accept: "text/event-stream" },
          signal: controller.signal,
        });
        if (!res.ok || !res.body) throw new Error(`SSE ${res.status}`);
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        while (alive) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const parts = buf.split("\n\n");
          buf = parts.pop() ?? "";
          for (const part of parts) {
            const lines = part.split("\n").filter((l) => l.startsWith("data:"));
            for (const l of lines) {
              try {
                const payload = JSON.parse(l.slice(5).trim()) as { ts: string; level: LogLevel; source: string; msg: string };
                if (level !== "all" && payload.level !== level) continue;
                if (search && !payload.msg.toLowerCase().includes(search.toLowerCase())) continue;
                const entry: LogRow = {
                  id: `${payload.source}-${payload.ts}-${Math.random().toString(36).slice(2, 6)}`,
                  ts: payload.ts,
                  level: payload.level,
                  source: payload.source as SourceId,
                  msg: payload.msg,
                };
                setRows((prev) => {
                  if (prev.some((p) => p.ts === entry.ts && p.msg === entry.msg)) return prev;
                  return [entry, ...prev].slice(0, 600);
                });
                if (!latestTsRef.current || new Date(entry.ts).getTime() > new Date(latestTsRef.current).getTime()) {
                  latestTsRef.current = entry.ts;
                }
                if (followRef.current && viewportRef.current && viewportRef.current.scrollTop < 40) viewportRef.current.scrollTop = 0;
} catch {
                  // Evento SSE malformado: se descarta y el stream sigue abierto.
                }
              }
          }
        }
      } catch (err) {
        if (!alive || controller.signal.aborted) return;
        // reconexión con backoff si SSE falla (Docker no disponible) -> polling fallback 3s
        const isAbort = err instanceof DOMException && err.name === "AbortError";
        if (!isAbort) {
          retryTimer = setTimeout(() => { void startSSE(); }, 3000);
        }
      }
    };
    void startSSE();
    return () => {
      alive = false;
      if (retryTimer) clearTimeout(retryTimer);
      controller.abort();
    };
  }, [live, order, activeSource, level, search, getLogsTail, token]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearch(searchInput.trim());
  };

  const handleDownload = () => {
    const lines = rows.map((r) => `${r.ts} [${r.level.toUpperCase().padEnd(5)}] ${r.source} — ${r.msg}`).join("\n");
    const blob = new Blob([lines], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `logs-${activeSource}-${new Date().toISOString().slice(0, 10)}.log`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(id);
      setTimeout(() => setCopied(null), 1400);
    });
  };

  const stationHealth = sources.find(source => source.id === 'azuracast')?.health;
  const sourceLabel = sourceState === 'loading' ? 'Consultando fuentes…'
    : sourceState === 'failed' ? sources.length ? 'Fuentes sin actualizar' : 'Fuentes no disponibles'
    : stationHealth === 'ok' ? 'AzuraCast estable' : stationHealth === 'warn' ? 'Aviso en AzuraCast'
    : stationHealth === 'error' ? 'Error en AzuraCast' : 'AzuraCast sin datos';

  const maxHist = Math.max(1, ...hist.map((h) => h.count));

  return (
    <div className="space-y-5">
      <header>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-semibold">Bitácora de emisión</h1>
            <p className="mt-1.5 max-w-[62ch] text-sm leading-relaxed text-muted-foreground">
              Filtra por servicio y severidad o consulta los cambios realizados desde el panel.
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
          <Button size="sm" variant={search === '[AdminActivity]' ? 'secondary' : 'outline'}
            aria-pressed={search === '[AdminActivity]'} onClick={() => {
              const next = search === '[AdminActivity]' ? '' : '[AdminActivity]';
              setLive(false);
              setLevel('all');
              setActiveSource('all');
              setSearchInput(next);
              setSearch(next);
            }}>Actividad administrativa</Button>
          <span role="status" className="inline-flex items-center gap-1.5 text-muted-foreground">
            <Activity className="size-4" />{sourceLabel}
          </span>
          {sourceState === 'failed' && <Button size="sm" variant="outline" onClick={() => void loadSources()}>Reintentar</Button>}
          <span className="ml-auto hidden items-center gap-1.5 font-mono text-[11px] text-faint sm:flex">
            <Eye className="h-3 w-3" /> usa <kbd className="rounded border border-border bg-sunken px-1 py-0.5">/</kbd> para buscar · <kbd className="rounded border border-border bg-sunken px-1 py-0.5">L</kbd> vivo
          </span>
        </div>
      </header>

      {/* ── Layout: patchbay + deck ─────────────────────────── */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
        {/* Patchbay */}
        <label className="grid gap-2 text-sm lg:hidden">
          Fuente
          <select className="min-h-11 w-full rounded-md border bg-card px-3" value={activeSource}
            onChange={event => setActiveSource(event.target.value as SourceId)}>
            <option value="all">Todas las fuentes</option>
            {sources.map(source => <option key={source.id} value={source.id}>{source.shortLabel}</option>)}
          </select>
        </label>
        <Card className="hidden gap-0 self-start overflow-hidden py-0 lg:sticky lg:top-[68px] lg:flex">
          <CardHeader className="border-b border-border bg-sunken/40 py-3">
            <CardTitle className="flex items-center gap-2 font-mono text-xs font-medium uppercase tracking-[0.14em] text-faint">
              <Layers className="h-3.5 w-3.5" />
              Fuentes
            </CardTitle>
          </CardHeader>
          <CardContent className="p-2">
            <div className="space-y-1">
              {/* All */}
              <button
                onClick={() => setActiveSource("all")}
                className={`group flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${activeSource === "all" ? "border-primary/30 bg-primary/10" : "border-transparent bg-sunken/60 hover:bg-accent"}`}
              >
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-foreground text-background">
                  <Layers className="h-3.5 w-3.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block text-sm font-semibold leading-none ${activeSource === "all" ? "text-primary" : ""}`}>Todas</span>
                  <span className="block truncate font-mono text-[11px] text-faint">{sources.length} servicios</span>
                </span>
                <span className="font-mono text-xs tabular-nums text-faint">{sourceState === 'ready' ? sources.reduce((a, s) => a + s.total, 0) : '—'}</span>
              </button>

              {sources.map((s) => {
                const Icon = SOURCE_ICONS[s.id] ?? Server;
                const isActive = activeSource === s.id;
                const errors = (s.counts.error ?? 0) + (s.counts.fatal ?? 0);
                return (
                  <button
                    key={s.id}
                    onClick={() => setActiveSource(s.id as SourceId)}
                    className={`group flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${isActive ? "border-primary/30 bg-primary/10" : "border-transparent bg-card hover:bg-accent"}`}
                  >
                    <span className="relative grid h-7 w-7 place-items-center rounded-lg border border-border bg-sunken">
                      <Icon className="h-3.5 w-3.5 text-muted-foreground group-hover:text-foreground" />
                      <span className={`absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-card ${levelDot(s.lastLevel)}`} aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-sm font-medium leading-none ${isActive ? "text-primary" : "text-foreground"}`}>{s.shortLabel}</span>
                      <span className="block truncate font-mono text-[11px] text-faint">{s.label.split("·")[0].trim()}</span>
                    </span>
                    <span className="flex flex-col items-end gap-1">
                      {errors > 0 ? (
                        <span className="rounded-full bg-destructive/15 px-1.5 py-0.5 font-mono text-[11px] font-medium leading-none text-destructive ring-1 ring-destructive/15">{errors}</span>
                      ) : (
                        <span className="h-2 w-2 rounded-full bg-success/70" aria-hidden />
                      )}
                      <span className="font-mono text-[11px] tabular-nums text-faint">{timeAgo(s.lastAt)}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-3 rounded-xl border border-border bg-sunken p-3">
              <p className="font-mono text-[11px] uppercase tracking-widest text-faint">Leyenda</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-info/20 bg-info/10 px-2 py-0.5 text-xs text-info"><span className="h-1.5 w-1.5 rounded-full bg-info" />info</span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-warning/20 bg-warning/10 px-2 py-0.5 text-xs text-warning"><span className="h-1.5 w-1.5 rounded-full bg-warning" />warn</span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-destructive/20 bg-destructive/10 px-2 py-0.5 text-xs text-destructive"><span className="h-1.5 w-1.5 rounded-full bg-destructive" />error</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Deck */}
        <div className="space-y-3">
          {/* Transport + filters */}
          <Card className="overflow-hidden py-0">
            <CardContent className="space-y-3 p-3 sm:p-4">
              {/* Row 1: search + transport */}
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                <form onSubmit={handleSearch} className="relative flex min-w-0 flex-1 items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
                    <Input
                        ref={searchField} aria-keyshortcuts="/"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      aria-label="Buscar en los registros" placeholder="Buscar…"
                      className="h-9 border-border bg-sunken pl-9 pr-9 text-sm placeholder:text-faint focus-visible:ring-primary/20"
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          setSearchInput("");
                          setSearch("");
                        }
                      }}
                    />
                    {searchInput && (
                      <button type="button" onClick={() => { setSearchInput(""); setSearch(""); }} className="absolute right-2 top-1/2 -translate-y-1/2 text-faint hover:text-foreground" aria-label="Limpiar búsqueda">
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  <Button type="submit" size="sm" className="h-9 rounded-full">
                    <Filter className="h-3.5 w-3.5" /> Buscar
                  </Button>
                </form>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Button variant={live ? "default" : "outline"} size="sm" onClick={() => setLive((v) => !v)} className={`rounded-full gap-1.5 ${live ? "bg-primary text-primary-foreground" : "border-border bg-card"}`} aria-keyshortcuts="L" aria-pressed={live} title="Seguir vivo (L)">
                    {live ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    {live ? "Pausar" : "Seguir"}
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setOrder((o) => (o === "desc" ? "asc" : "desc"))} className="rounded-full border-border bg-card gap-1.5" title="Invertir orden">
                    <ArrowUpDown className="h-3.5 w-3.5" />
                    {order === "desc" ? "Recientes" : "Antiguos"}
                  </Button>
                  <Button variant="outline" size="icon" onClick={handleDownload} className="h-9 w-9 rounded-full border-border bg-card" title="Descargar .log" aria-label="Descargar">
                    <Download className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {/* Row 2: level chips + active source pill + clear */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {LEVEL_ORDER.map((lvl) => {
                    const active = level === lvl;
                    return (
                      <button
                        key={lvl}
                        aria-pressed={active}
                        onClick={() => setLevel(lvl as LogLevel | "all")}
                        className={`rounded-full border px-2.5 py-1 font-mono text-xs font-medium transition-colors active:scale-[0.97] ${active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground"}`}
                      >
                        {lvl === "all" ? "Todos" : lvl.toUpperCase()}
                      </button>
                    );
                  })}
                </div>
                <span className="hidden h-4 w-px bg-border sm:block" aria-hidden />
                <span className="hidden items-center gap-1.5 rounded-full border border-border bg-sunken px-2.5 py-1 text-xs lg:inline-flex">
                  <span className={`h-2 w-2 rounded-full ${SOURCE_DOT[activeSource] ?? "bg-primary"}`} aria-hidden />
                  {activeMeta ? activeMeta.label : activeSource === "all" ? "Todas las fuentes" : activeSource}
                </span>
                {(search || level !== "all") && (
                  <Button variant="ghost" size="sm" onClick={() => { setSearch(""); setSearchInput(""); setLevel("all"); }} className="h-7 gap-1 rounded-full text-xs text-muted-foreground">
                    <Trash2 className="h-3.5 w-3.5" /> Limpiar filtros
                  </Button>
                )}
                <span className="ml-auto font-mono text-xs text-faint hidden sm:inline">{activeMeta ? `${activeMeta.total} eventos · último ${timeAgo(activeMeta.lastAt)}` : ""}</span>
              </div>

              {!logFailed && hist.length > 0 && <div className="rounded-xl border border-border bg-sunken p-2">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Registros · 60 min</span>
                  <span className="font-mono text-[11px] tabular-nums text-faint">{hist.filter((h) => h.errors > 0).length} min con error</span>
                </div>
                <div className="flex h-10 items-end gap-px overflow-hidden rounded-lg bg-card/40 p-1">
                  {hist.map((h, i) => {
                    const pct = Math.max(4, Math.round((h.count / maxHist) * 100));
                    const errPct = h.errors > 0 ? Math.max(2, Math.round((h.errors / Math.max(1, maxHist)) * 100)) : 0;
                    const tsLabel = new Date(h.ts).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" });
                    return (
                      <div key={h.ts} className="group relative flex h-full flex-1 flex-col justify-end gap-px" style={{ minWidth: 0 }}>
                        <div
                          className="w-full rounded-sm bg-border transition-colors group-hover:bg-primary/30"
                          style={{ height: `${pct}%`, opacity: h.count === 0 ? 0.15 : 0.9 }}
                          title={`${tsLabel} · ${h.count} líneas · ${h.errors} errores`}
                        />
                        {errPct > 0 && (
                          <div className="absolute inset-x-0 bottom-0 rounded-sm bg-destructive/80" style={{ height: `${Math.max(3, errPct * 0.6)}%` }} aria-hidden />
                        )}
                        {/* subtle tick every 10m */}
                        {i % 10 === 0 && <span className="absolute -bottom-px left-0 h-px w-full bg-border/50" aria-hidden />}
                      </div>
                    );
                  })}
                </div>
              </div>}
            </CardContent>
          </Card>

          <Card className="gap-0 overflow-hidden py-0">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 border-b border-border bg-sunken/50 py-3">
              <CardTitle className="flex items-center gap-2 font-mono text-xs font-medium uppercase tracking-[0.14em] text-faint">
                <Terminal className="h-3.5 w-3.5" />
                {activeSource === 'all' ? 'Registros' : activeMeta?.shortLabel ?? activeSource}
                {!loading && !logFailed && <span className="font-normal text-muted-foreground">· {rows.length} líneas</span>}
              </CardTitle>
              <Button variant="ghost" size="sm" onClick={() => void loadLogs()} className="h-7 gap-1 rounded-full text-xs">
                Recargar
              </Button>
            </CardHeader>
            <div className="relative">
              {/* Playhead when live */}
              {live && order === "desc" && !shouldReduceMotion && (
                <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-10 h-px bg-gradient-to-r from-transparent via-primary/50 to-transparent" />
              )}
              {/* Sprocket + scanline viewport */}
              <div
                ref={viewportRef}
                className="relative max-h-[540px] overflow-auto overscroll-contain bg-[hsl(225_26%_6.5%)] font-mono text-xs leading-5"
                style={{
                  scrollbarWidth: "thin",
                  scrollbarColor: "hsl(var(--border)) transparent",
                }}
              >
                <div className="relative">
                  {loading ? (
                    <div className="space-y-1 p-3">
                      {Array.from({ length: 10 }).map((_, i) => (
                        <div key={i} className="h-5 animate-pulse rounded bg-muted" style={{ opacity: 1 - i * 0.07 }} />
                      ))}
                    </div>
                  ) : logFailed ? (
                    <div role="alert" className="grid justify-items-center gap-3 py-10 text-sm">
                      No se pudieron cargar los registros.
                      <Button variant="outline" size="sm" onClick={() => void loadLogs()}>Reintentar</Button>
                    </div>
                  ) : rows.length === 0 ? (
                    <div className="grid place-items-center gap-2 px-6 py-16 text-center">
                      <Terminal className="h-8 w-8 text-faint/40" />
                      <p className="font-mono text-sm text-faint">Sin líneas para este filtro.</p>
                      <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">Cambia la fuente o el nivel de gravedad, o limpia la búsqueda.</p>
                      <Button variant="outline" size="sm" onClick={() => { setSearch(""); setSearchInput(""); setLevel("all"); }} className="mt-1 rounded-full border-border bg-muted text-faint hover:bg-accent hover:text-foreground">
                        Limpiar filtros
                      </Button>
                    </div>
                  ) : (
                    <ul className="divide-y divide-border/60">
                      <AnimatePresence initial={false}>
                        {rows.map((row, idx) => {
                          const cfg = LEVEL_CFG[row.level] ?? LEVEL_CFG.info;
                          const isSelected = selected?.id === row.id;
                          // subtle stagger
                          return (
                            <motion.li
                              key={row.id}
                              layout={!shouldReduceMotion}
                              initial={shouldReduceMotion ? false : { opacity: 0, y: 2 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0 }}
                              transition={shouldReduceMotion ? { duration: 0.08 } : { duration: 0.18, delay: Math.min(idx * 0.004, 0.06) }}
                              className={`group flex gap-0 border-l-2 bg-transparent text-left transition-colors hover:bg-accent focus-within:bg-accent ${row.level === "error" || row.level === "fatal" ? "border-l-destructive/60 hover:border-l-destructive" : row.level === "warn" ? "border-l-warning/50" : "border-l-transparent"}`}
                            >
                              <button
                                onClick={() => setSelected((s) => (s?.id === row.id ? null : row))}
                                className="flex min-w-0 flex-1 items-start gap-2 px-2 py-1.5 text-left focus-visible:outline-none sm:gap-3 sm:px-3"
                              >
                                <span className="hidden shrink-0 tabular-nums text-[11px] text-faint sm:inline" style={{ minWidth: "92px" }}>
                                  {formatTime(row.ts)}
                                </span>
                                <span className="shrink-0 sm:hidden tabular-nums text-[11px] text-faint" style={{ minWidth: "58px" }}>
                                  {new Date(row.ts).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}
                                </span>
                                <span className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0 text-[10px] font-medium leading-none tracking-wide ${cfg.cls}`}>
                                  <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} aria-hidden />
                                  {cfg.label}
                                </span>
                                <span className="hidden shrink-0 rounded border border-border bg-muted px-1.5 py-0 font-mono text-[10px] leading-[18px] tracking-wide text-muted-foreground sm:inline-flex">
                                  {row.source.toUpperCase()}
                                </span>
                                <span className="min-w-0 flex-1 break-all text-left text-[12px] leading-5 text-foreground">
                                  {row.msg}
                                  {row.meta && (
                                    <span className="ml-2 font-mono text-[11px] text-faint">
                                      {row.meta.reqId ? `· ${String(row.meta.reqId).slice(0, 14)}` : ""}
                                      {row.meta.durMs ? ` · ${String(row.meta.durMs)}ms` : ""}
                                    </span>
                                  )}
                                </span>
                              </button>
                              <span className="hidden shrink-0 items-center gap-1 pr-2 pt-1.5 sm:flex">
                                <button
                                  onClick={() => handleCopy(`${row.ts} [${row.level}] ${row.source} ${row.msg}`, row.id)}
                                  className="grid h-6 w-6 place-items-center rounded-md border border-transparent bg-muted text-faint hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                  title="Copiar línea"
                                  aria-label="Copiar"
                                >
                                  {copied === row.id ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
                                </button>
                              </span>
                              {isSelected && (
                                <span className="hidden w-px self-stretch bg-primary/40 sm:block" aria-hidden />
                              )}
                            </motion.li>
                          );
                        })}
                      </AnimatePresence>
                    </ul>
                  )}
                </div>
              </div>
            </div>

            {/* footer actions */}
            <div className="flex flex-wrap items-center gap-2 border-t border-border bg-sunken/40 px-3 py-2.5">
              {nextCursor ? (
                <Button variant="outline" size="sm" onClick={() => void loadLogs({ cursor: nextCursor, append: true })} disabled={loadingMore} className="rounded-full border-border bg-card gap-1.5">
                  {loadingMore ? "Cargando…" : "Cargar más antiguos"}
                </Button>
              ) : (
                <span className="font-mono text-xs text-faint">Fin de la cinta capturada (18h).</span>
              )}
              <span className="ml-auto hidden font-mono text-xs text-faint sm:inline">
                {rows.length} líneas · {hist.reduce((a, b) => a + b.count, 0)} en la última hora
              </span>
              <Button variant="ghost" size="sm" onClick={handleDownload} className="gap-1.5 rounded-full text-xs">
                <Download className="h-3.5 w-3.5" /> Descargar .log
              </Button>
            </div>
          </Card>
        </div>
      </div>

      <Sheet open={!!selected} onOpenChange={open => !open && setSelected(null)}>
        {selected && (
          <SheetContent className="w-full overflow-auto sm:max-w-xl">
              <div className="border-b border-border bg-sunken/50 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <SheetTitle>Detalle de línea</SheetTitle>
                    <SheetDescription className="mt-1 break-all font-mono text-xs">{selected.id}</SheetDescription>
                    <p className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${LEVEL_CFG[selected.level].cls}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${LEVEL_CFG[selected.level].dot}`} /> {LEVEL_CFG[selected.level].label}
                      </span>
                      <span className="rounded-full border border-border bg-sunken px-2 py-0.5 font-mono text-xs">{selected.source}</span>
                      <span className="font-mono text-xs text-faint">{new Date(selected.ts).toLocaleString("es-CO")}</span>
                    </p>
                  </div>
                </div>
              </div>
              <div className="space-y-3 p-4">
                <div className="rounded-xl border border-border bg-sunken p-3">
                  <p className="font-mono text-xs leading-relaxed text-foreground">{selected.msg}</p>
                </div>
                {selected.meta && (
                  <div>
                    <p className="mb-1.5 font-mono text-xs font-medium text-faint">Meta</p>
                    <pre className="max-h-40 overflow-auto rounded-xl border border-border bg-sunken p-3 font-mono text-xs leading-relaxed text-muted-foreground">
                      {JSON.stringify(selected.meta, null, 2)}
                    </pre>
                  </div>
                )}
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => handleCopy(JSON.stringify(selected, null, 2), "drawer")} className="gap-1.5 rounded-full">
                    {copied === "drawer" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    {copied === "drawer" ? "Copiado" : "Copiar JSON"}
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setSelected(null)} className="rounded-full border-border bg-card">
                    Cerrar
                  </Button>
                </div>
              </div>
          </SheetContent>
        )}
      </Sheet>
    </div>
  );
}

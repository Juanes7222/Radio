import { lazy, Suspense, useState } from "react";
import type { ManagedRun, ReportIndex, RunSettings } from "../../../scripts/loadtest/control-room/model.ts";
import { api } from "./api";
import { Parameters, profileLabel } from "./Parameters";
import { isActive, RunProgress } from "./RunProgress";
import { usePolling } from "./usePolling";

const date = new Intl.DateTimeFormat("es-CO", { dateStyle: "short", timeStyle: "short" });
const Monitor = lazy(async () => ({ default: (await import("./Monitor")).Monitor }));
const activeInterval = (run: ManagedRun | null) => isActive(run) ? 750 : 2_000;

export function App() {
  const { data, error } = usePolling<ReportIndex>("reports", true);
  const { data: run, error: runError, update: updateRun } = usePolling<ManagedRun | null>("run", true, activeInterval);
  const [selected, setSelected] = useState<string | null>(null);
  const [pausedReport, setPausedReport] = useState<string>();
  const [collector, setCollector] = useState("");
  const [automatic, setAutomatic] = useState(true);
  const reports = data?.reports ?? [];
  const followRun = selected === "@run" || (selected === null && isActive(run));
  const showCurrentRun = followRun && !pausedReport;
  const shown = showCurrentRun ? run?.instances.find((instance) => reports.some(({ name }) => name === instance.report))?.report : pausedReport || selected;
  const report = shown ? reports.find(({ name }) => name === shown) : showCurrentRun ? undefined : reports[0];
  const currentCollector = data?.collectors.includes(collector) ? collector : "";

  function view(name: string): void {
    setSelected(name);
    setPausedReport(undefined);
    setAutomatic(true);
  }

  async function start(settings: RunSettings): Promise<void> {
    const started = await api<ManagedRun>("run", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settings),
    });
    updateRun(started);
    view("@run");
  }

  async function stop(id: string): Promise<void> {
    const stopped = await api<ManagedRun>("stop", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }),
    });
    updateRun(stopped);
  }

  return (
    <>
      <header className="border-b border-rule bg-surface">
        <div className="mx-auto flex max-w-screen-2xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <span className="text-sm font-semibold">Radio <span className="mx-2 text-muted" aria-hidden="true">/</span> Pruebas de rendimiento</span>
          <span className="flex items-center gap-2 text-xs text-muted"><span className="size-2 rounded-full bg-accent" aria-hidden="true" />Panel local</span>
        </div>
      </header>
      <main className="mx-auto max-w-screen-2xl px-4 pb-12 pt-7 sm:px-8 sm:pt-9">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Sala de carga</h1>
            <p className="mt-1 text-sm text-muted sm:text-base">Inspecciona la respuesta del sistema mientras k6 aumenta la carga.</p>
          </div>
          <a className="action-secondary inline-flex items-center min-[1100px]:hidden" href="#parameters-title">Editar parámetros</a>
        </div>
        <div className="grid items-start gap-4 min-[1100px]:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="grid min-w-0 gap-4">
            <RunProgress key={run?.id} run={run} error={runError} reports={reports} selectedReport={report?.name} onSelectReport={view} onStop={stop} />
            <section className="panel grid gap-3 p-4 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto] md:items-end" aria-label="Selección de reporte">
              <label className="min-w-0">Reporte k6
                <select value={followRun ? "@run" : selected ?? ""} disabled={!reports.length && !run} onChange={(event) => view(event.target.value)}>
                  <option value="">{reports.length ? "Seguir el reporte más reciente" : "Sin reportes disponibles"}</option>
                  {run && <option value="@run">Reporte de la prueba de la sala</option>}
                  {selected && selected !== "@run" && !report && <option value={selected}>Reporte retirado de reports/</option>}
                  {reports.map((file) => <option key={file.name} value={file.name}>{profileLabel(file.profile)} · {file.path} · i{file.instance} · {date.format(file.startedAt)}</option>)}
                </select>
              </label>
              <label className="min-w-0">Recolector del VPS
                <select value={currentCollector} disabled={!data?.collectors.length} onChange={(event) => { setCollector(event.target.value); setPausedReport(undefined); setAutomatic(true); }}>
                  <option value="">{data?.collectors.length ? "Sin CSV seleccionado" : "Sin CSV disponible"}</option>
                  {data?.collectors.map((file) => <option key={file}>{file}</option>)}
                </select>
              </label>
              <button type="button" className="action-secondary" disabled={automatic && !report} onClick={() => { setPausedReport(automatic ? report?.name : undefined); setAutomatic(!automatic); }}>
                {automatic ? "Pausar vista" : "Reanudar vista"}
              </button>
            </section>
            {error && <p className="panel px-5 py-4 text-sm text-error" role="alert">{error}</p>}
            {report ? <Suspense fallback={<p className="panel px-5 py-8 text-sm text-muted" role="status">Cargando gráficas…</p>}>
              <Monitor key={`${report.name}:${currentCollector}`} report={report} collector={currentCollector} automatic={automatic} />
            </Suspense> : (
              <section className="panel overflow-hidden" aria-labelledby="empty-title">
                <div className="border-b border-rule px-5 py-5 sm:px-6"><h2 className="text-xl font-semibold" id="empty-title">Tráfico de la prueba</h2></div>
                <div className="empty-trace flex min-h-64 items-center px-5 py-10 sm:px-8">
                  {data ? <div className="max-w-md rounded-lg bg-surface p-5">
                    <h3 className="text-lg font-semibold">{showCurrentRun ? isActive(run) ? "Esperando el reporte de la prueba" : "La prueba no tiene un reporte disponible" : shown ? "El reporte ya no está disponible" : "Aún no hay reportes de k6"}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted">{showCurrentRun ? "Las métricas aparecen cuando k6 escribe los primeros puntos." : shown ? "Selecciona otro reporte para seguir viendo métricas." : <>Ejecuta una prueba desde el panel. Cuando k6 escriba en <code>reports/</code>, verás aquí el tráfico y la latencia.</>}</p>
                  </div> : <p className="rounded-md bg-surface px-4 py-2 text-sm text-muted" role="status">{error ? "Esperando conexión con la sala local…" : "Buscando reportes de k6…"}</p>}
                </div>
              </section>
            )}
          </div>
          <Parameters runDisabled={run === undefined || !!runError || isActive(run)} onRun={start} />
        </div>
      </main>
    </>
  );
}

import { useState } from "react";
import type { ManagedRun, ReportFile, RunStatus } from "../../../scripts/loadtest/control-room/model.ts";
import { errorMessage } from "./api";
import { profileLabel } from "./Parameters";

const labels: Record<RunStatus, string> = {
  starting: "Iniciando", running: "En ejecución", stopping: "Deteniendo",
  finished: "Finalizada", failed: "Fallida", truncated: "Detenida · reporte parcial",
};

export function isActive(run: ManagedRun | null | undefined): boolean {
  return run?.status === "starting" || run?.status === "running" || run?.status === "stopping";
}

interface ProgressProps {
  run: ManagedRun | null | undefined;
  error?: string;
  reports: ReportFile[];
  selectedReport?: string;
  onSelectReport: (name: string) => void;
  onStop: (id: string) => Promise<void>;
}

export function RunProgress({ run, error, reports, selectedReport, onSelectReport, onStop }: ProgressProps) {
  const [stopError, setStopError] = useState("");
  const [requestingStop, setRequestingStop] = useState(false);

  async function stop(id: string): Promise<void> {
    setRequestingStop(true);
    setStopError("");
    try {
      await onStop(id);
    } catch (failure) {
      setStopError(errorMessage(failure));
    } finally {
      setRequestingStop(false);
    }
  }

  const elapsed = run ? Math.max(0, Math.floor(((run.finishedAt ?? Date.now()) - run.startedAt) / 1000)) : 0;
  const total = run?.settings.instances ?? 1;
  const completed = run?.instances.filter(({ status }) => status === "finished" || status === "failed" || status === "truncated").length ?? 0;
  const clock = [Math.floor(elapsed / 60), elapsed % 60].map((value) => String(value).padStart(2, "0")).join(":");

  return <section className="panel px-5 py-4" aria-labelledby="run-progress-title">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 id="run-progress-title" className="text-lg font-semibold">Ejecución de k6</h2>
        <p className={`mt-0.5 text-sm ${run?.status === "failed" ? "text-error" : isActive(run) ? "text-throughput" : "text-muted"}`} role="status">
          {run ? labels[run.status] : run === null ? "Sin pruebas iniciadas desde esta sala" : error ? "Sin conexión con la sala" : "Consultando estado…"}
        </p>
      </div>
      {run && isActive(run) && <button className="action-secondary text-warning" type="button" disabled={requestingStop || run.status === "stopping"} onClick={() => void stop(run.id)}>
        {requestingStop || run.status === "stopping" ? "Deteniendo…" : "Detener prueba"}
      </button>}
    </div>
    {(error || run?.error || stopError) && <p className="mt-3 text-sm text-error" role="alert">{error || run?.error || stopError}</p>}
    {run && <>
      <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-rule pt-3 text-sm sm:grid-cols-4">
        <div><dt className="text-muted">Perfil</dt><dd>{profileLabel(run.settings.profile)}</dd></div>
        <div><dt className="text-muted">Camino</dt><dd>{run.settings.path}</dd></div>
        <div><dt className="text-muted">Transcurrido</dt><dd className="tabular-nums">{clock}</dd></div>
        <div className="min-w-0"><dt className="text-muted">Marcador</dt><dd className="break-all tabular-nums">{run.marker ?? "—"}</dd></div>
      </dl>
      <label htmlFor="run-instances-progress" className="mt-4 block text-sm text-muted">Instancias terminadas · {completed} de {total}</label>
      <progress id="run-instances-progress" className="block h-2 w-full accent-accent" max={total} value={completed} />
      {run.instances.length > 0 && <ul className="mt-3 divide-y divide-rule">
        {run.instances.map((instance) => {
          const hasReport = reports.some(({ name }) => name === instance.report);
          return <li key={instance.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 text-sm">
            <span>Instancia {instance.id} <span className="text-muted">· {labels[instance.status]}{instance.exitCode === 99 ? " · Umbral incumplido" : ""}</span></span>
            {hasReport && (selectedReport === instance.report
              ? <span className="text-xs text-muted">Métricas seleccionadas</span>
              : <button type="button" className="action-secondary" onClick={() => onSelectReport(instance.report)}>Ver métricas <span className="sr-only">de la instancia {instance.id}</span></button>)}
          </li>;
        })}
      </ul>}
    </>}
  </section>;
}

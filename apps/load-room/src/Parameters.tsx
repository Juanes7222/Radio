import { useEffect, useState, type FormEvent } from "react";
import type { RunSettings, SettingsResponse } from "../../../scripts/loadtest/control-room/model.ts";
import { api, errorMessage } from "./api";

const profileLabels: Record<string, string> = {
  smoke: "Verificación rápida", "public-reads": "Lecturas públicas", "public-writes": "Escrituras públicas",
  "admin-reads": "Lecturas administrativas", "worker-reads": "Lecturas del worker",
  capacity: "Capacidad", "capacity-mixed": "Capacidad mixta", "search-isolated": "Búsqueda aislada",
};

export function profileLabel(profile: string): string {
  return profileLabels[profile] ?? profile;
}

interface ParameterActions {
  runDisabled: boolean;
  onRun: (settings: RunSettings) => Promise<void>;
}

export function Parameters(actions: ParameterActions) {
  const [result, setResult] = useState<SettingsResponse>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    api<SettingsResponse>("settings", { signal: controller.signal }).then(setResult).catch((failure: unknown) => {
      if (!controller.signal.aborted) setError(errorMessage(failure));
    });
    return () => controller.abort();
  }, []);

  return (
    <aside className="panel px-5 py-6 sm:px-6" aria-labelledby="parameters-title">
      <h2 id="parameters-title" className="scroll-mt-4 text-xl font-semibold" tabIndex={-1}>Parámetros de prueba</h2>
      <p className="mt-1 text-sm text-muted">Elige el escenario y ejecuta k6 durante la ventana de mantenimiento.</p>
      {result ? <ParameterForm initial={result} {...actions} /> : <p className="mt-6 text-sm" role="status">{error || "Cargando parámetros…"}</p>}
    </aside>
  );
}

function ParameterForm({ initial, runDisabled, onRun }: { initial: SettingsResponse } & ParameterActions) {
  const [profile, setProfile] = useState(initial.settings.profile);
  const [result, setResult] = useState(initial);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"run" | "save" | null>(null);
  const [dirty, setDirty] = useState(false);
  const capacity = profile.startsWith("capacity");
  const isolatedSearch = profile === "search-isolated";

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const action = submitter instanceof HTMLButtonElement && submitter.value === "run" ? "run" : "save";
    if (action === "run" && runDisabled) return;
    const values = new FormData(event.currentTarget);
    const path = values.get("path") === "origin" ? "origin" : "edge";
    const settings: RunSettings = { profile, path };
    const vus = values.get("vus");
    const duration = values.get("duration");
    const maximum = values.get("maximum");
    const instances = values.get("instances");
    if (vus) settings.vus = Number(vus);
    if (typeof duration === "string" && duration) settings.duration = duration;
    if (maximum) settings.vusMax = maximum === "1600" ? 1600 : 800;
    if (instances) settings.instances = Number(instances);
    setBusy(action);
    setError("");
    setFeedback("");
    try {
      if (action === "run") {
        await onRun(settings);
        return;
      }
      const saved = await api<SettingsResponse>("settings", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settings),
      });
      setResult(saved);
      setDirty(false);
      setFeedback("Parámetros guardados.");
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(null);
    }
  }

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(result.command);
      setFeedback("Comando copiado.");
    } catch {
      setFeedback("Selecciona el comando y cópialo manualmente.");
    }
  }

  return (
    <>
      <form className="mt-5" aria-labelledby="parameters-title" onSubmit={submit} onChange={() => { setDirty(true); setFeedback(""); setError(""); }}>
        <fieldset className="grid gap-4" disabled={busy !== null}>
          <legend className="sr-only">Opciones del escenario</legend>
          <label>Perfil<select value={profile} onChange={(event) => setProfile(event.target.value)} name="profile">
            {initial.profiles.map((item) => <option key={item} value={item}>{profileLabel(item)}</option>)}
          </select></label>
          <label>Camino<select name="path" defaultValue={initial.settings.path}>
            <option value="edge">edge · dominio público</option><option value="origin">origin · conexión directa</option>
          </select></label>
          <div className="grid grid-cols-2 gap-3" key={profile}>
            {capacity ? <>
              <label>Escala de VUs<select name="maximum" defaultValue={result.settings.vusMax ?? ""}>
                <option value="">Por defecto</option><option value="800">800 VUs</option><option value="1600">1600 VUs</option>
              </select></label>
              <label>Instancias<input name="instances" type="number" min="1" step="1" placeholder="1" defaultValue={result.settings.instances} /></label>
            </> : <>
              {isolatedSearch ? <label>VUs<input value="20" readOnly /></label> : <label>VUs<input name="vus" type="number" min="1" step="1" placeholder="Por defecto" defaultValue={result.settings.vus} /></label>}
              <label>Duración<input name="duration" pattern="[1-9][0-9]{0,8}[smh]" aria-describedby="duration-format" placeholder="Por defecto" defaultValue={result.settings.duration} /></label>
              <p className="col-span-2 text-xs text-muted" id="duration-format">Formato de duración 30s, 2m o 1h.</p>
            </>}
          </div>
          {profile === "public-writes" && <p className="text-sm text-warning">Este perfil genera escrituras. Sigue las guardas del runbook.</p>}
          <div className="grid gap-2">
            <button type="submit" value="save" className="action-secondary">{busy === "save" ? "Guardando…" : "Guardar parámetros"}</button>
            <button type="submit" value="run" className="action-primary" disabled={runDisabled}>{busy === "run" ? "Iniciando…" : "Ejecutar prueba"}</button>
          </div>
          {error && <p className="text-sm text-error" role="alert">{error}</p>}
        </fieldset>
      </form>
      <div className="mt-5 border-t border-rule pt-4">
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <h3 className="text-sm font-semibold">Comando guardado</h3>
          <button type="button" className="action-secondary" disabled={dirty || busy !== null} onClick={() => void copy()}>Copiar</button>
        </div>
        <code className="mt-2 block break-words rounded-md bg-inset p-3 text-xs leading-relaxed text-ink">{result.command}</code>
        {dirty && <p className="mt-2 text-xs text-muted">Guarda los cambios para actualizar el comando.</p>}
        <p className="mt-2 text-xs text-muted" role="status">{feedback}</p>
      </div>
    </>
  );
}

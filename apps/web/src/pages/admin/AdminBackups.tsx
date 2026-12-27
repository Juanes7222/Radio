import { useCallback, useEffect, useState } from "react";
import { Play, RefreshCw, ScrollText } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui-custom/ConfirmDialog";
import { useAdminApi } from "@/hooks/useAdminApi";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import type { BackupBundle, BackupOverview } from "@radio/types";
import { toast } from "sonner";

function formatBytes(bytes: number | null): string {
  if (bytes === null || Number.isNaN(bytes)) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("es-CO", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

function scopeBadge(scope: BackupBundle["scope"]) {
  return scope === "weekly" ? (
    <Badge className="border-info/25 bg-info/10 text-info">Semanal</Badge>
  ) : (
    <Badge variant="outline" className="border-border bg-sunken text-faint">
      Diario
    </Badge>
  );
}

export default function AdminBackups() {
  const { isSuperAdmin } = useAdminAuth();
  const { getBackups, getBackupLog, runBackup, restoreStagingBackup } = useAdminApi();
  const [overview, setOverview] = useState<BackupOverview | null>(null);
  const [logLines, setLogLines] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [confirmRun, setConfirmRun] = useState(false);
  const [restoreArchive, setRestoreArchive] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);

  const load = useCallback(() => {
    getBackups().then(
      (res) => {
        setOverview(res);
        setLoadError(null);
        setLoading(false);
      },
      () => {
        setLoadError("No se pudieron cargar los respaldos.");
        setLoading(false);
      }
    );
    getBackupLog(200).then(
      (res) => setLogLines(res.lines),
      () => setLogLines([])
    );
  }, [getBackups, getBackupLog]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!overview?.run.running) return;
    const id = setInterval(load, 5000);
    return () => clearInterval(id);
  }, [overview?.run.running, load]);

  const handleConfirmRun = useCallback(() => {
    setStarting(true);
    runBackup().then(
      () => {
        toast.success("Respaldo iniciado en segundo plano");
        setConfirmRun(false);
        load();
      },
      (err: unknown) => {
        const status = (err as { response?: { status?: number } })?.response?.status;
        toast.error(
          status === 409
            ? "Ya hay un respaldo en ejecución"
            : status === 503
              ? "El script de respaldo no está disponible en este servidor"
              : "No se pudo iniciar el respaldo"
        );
      }
    ).finally(() => setStarting(false));
  }, [runBackup, load]);

  async function handleConfirmRestore(): Promise<void> {
    if (!restoreArchive || restoring) return;
    setRestoring(true);
    try {
      await restoreStagingBackup(restoreArchive);
      toast.success("Copia remota verificada y restaurada en staging");
      setRestoreArchive(null);
    } catch {
      toast.error("No se pudo verificar y restaurar la copia remota");
    } finally {
      setRestoring(false);
    }
  }

  if (!isSuperAdmin) {
    return (
      <Card>
        <CardContent className="grid place-items-center gap-2 px-6 py-16 text-center">
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-faint">Sin acceso</p>
          <p className="text-sm text-muted-foreground">
            Solo el superadmin puede ver los respaldos.
          </p>
        </CardContent>
      </Card>
    );
  }

  const running = overview?.run.running ?? false;
  const status = overview?.status ?? null;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-semibold">Respaldos</h1>
          <p className="mt-1 text-sm text-muted-foreground">Copias diarias de la base de datos en Cloudflare R2.</p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={load}
            className="gap-1.5 rounded-full border-border bg-card"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Recargar
          </Button>
          <Button
            size="sm"
            onClick={() => setConfirmRun(true)}
            disabled={running || starting}
            className="gap-1.5 rounded-full"
          >
            <Play className="h-3.5 w-3.5" />
            {running ? "Respaldando…" : "Crear respaldo"}
          </Button>
        </div>
      </header>

      {loading ? (
        <div className="grid gap-3 md:grid-cols-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="h-36 animate-pulse rounded-2xl bg-muted" />
          ))}
        </div>
      ) : loadError ? (
        <Card>
          <CardContent className="grid place-items-center gap-2 px-6 py-16 text-center">
            <p className="text-sm text-muted-foreground">{loadError}</p>
            <Button variant="outline" size="sm" onClick={() => { setLoading(true); load(); }} className="rounded-full">
              Reintentar
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card className="py-0">
            <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-2 p-4">
              {running ? (
                <Badge className="border-warning/25 bg-warning/10 text-warning">En ejecución</Badge>
              ) : status?.status === "OK" ? (
                <Badge className="border-success/25 bg-success/10 text-success">Último respaldo correcto</Badge>
              ) : status?.status === "FAILED" ? (
                <Badge className="border-destructive/25 bg-destructive/10 text-destructive">Última ejecución fallida</Badge>
              ) : (
                <Badge variant="outline" className="border-border bg-sunken text-faint">
                  {(overview?.backups.length ?? 0) > 0
                    ? "Sin registro de la última ejecución"
                    : "Sin respaldos aún"}
                </Badge>
              )}
              {status && <span className="font-mono text-xs text-faint">
                Última ejecución · {formatDateTime(status.time)}
              </span>}
              {overview?.backups[0] && (
                <div className="min-w-0 text-sm">
                  <p className="text-muted-foreground">Respaldo más reciente disponible</p>
                  <p className="break-all font-mono text-xs">{overview.backups[0].name}</p>
                  <p className="text-xs text-faint">
                    {formatDateTime(overview.backups[0].mtime)} · {formatBytes(overview.backups[0].size)}
                  </p>
                </div>
              )}
              {overview?.run.triggeredBy && (
                <span className="font-mono text-[11px] text-faint">
                  Por: {overview.run.triggeredBy}
                </span>
              )}
            </CardContent>
          </Card>
          {status?.error && (
            <p className="rounded-xl border border-destructive/20 bg-destructive/10 px-3 py-2 font-mono text-xs text-destructive">
              {status.error}
            </p>
          )}
          {overview?.run.lastError && (
            <p className="rounded-xl border border-destructive/20 bg-destructive/10 px-3 py-2 font-mono text-xs text-destructive">
              {overview.run.lastError}
            </p>
          )}

          <Card className="py-0">
            <CardContent className="p-4">
              <p className="mb-3 text-base font-semibold">
                Historial de respaldos ({overview?.backups.length ?? 0})
              </p>
              {(overview?.backups.length ?? 0) === 0 ? (
                <p className="py-8 text-center text-sm text-faint">
                  Todavía no hay respaldos. Crea el primero con el botón superior.
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {overview?.backups.slice().sort((a, b) => Date.parse(b.mtime) - Date.parse(a.mtime)).map((bundle) => (
                    <li key={`${bundle.scope}-${bundle.name}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
                      <span className="min-w-0 flex-1 break-all font-mono text-xs">{bundle.name}</span>
                      {scopeBadge(bundle.scope)}
                      <span className="font-mono text-[11px] text-faint">{formatBytes(bundle.size)}</span>
                      <span className="font-mono text-[11px] text-faint">{formatDateTime(bundle.mtime)}</span>
                      {bundle.hasSha256 && <Badge variant="outline">Con SHA-256</Badge>}
                      {!bundle.hasSha256 && (
                        <Badge variant="outline" className="border-warning/25 text-warning">sin sha256</Badge>
                      )}
                      {overview.stagingRestore && bundle.hasSha256 && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-11"
                          disabled={restoring}
                          aria-label={`Restaurar ${bundle.name} en staging`}
                          onClick={() => setRestoreArchive(bundle.name)}
                        >
                          Restaurar en staging
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card className="py-0">
            <CardContent className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <p className="flex items-center gap-2 text-base font-semibold">
                  <ScrollText className="h-3.5 w-3.5" />
                  Log del respaldo
                </p>
                <Button variant="ghost" size="sm" onClick={load} className="gap-1.5 rounded-full">
                  <RefreshCw className="h-3.5 w-3.5" />
                  Actualizar
                </Button>
              </div>
              {logLines.length === 0 ? (
                <p className="py-6 text-center text-sm text-faint">Sin líneas de log todavía.</p>
              ) : (
                <pre className="max-h-96 overflow-auto rounded-xl bg-sunken p-3 font-mono text-[11px] leading-relaxed text-muted-foreground">
                  {logLines.join("\n")}
                </pre>
              )}
            </CardContent>
          </Card>
        </>
      )}

      <ConfirmDialog
        open={confirmRun}
        onOpenChange={(open) => !open && setConfirmRun(false)}
        title="¿Crear respaldo ahora?"
        description="Se ejecuta scripts/radio-backup.sh en segundo plano: snapshot de la base de datos, subida a R2 y poda de bundles viejos."
        confirmLabel="Respaldar"
        onConfirm={handleConfirmRun}
      />
      <ConfirmDialog
        open={restoreArchive !== null}
        onOpenChange={(open) => { if (!open && !restoring) setRestoreArchive(null); }}
        title="¿Restaurar esta copia en staging?"
        description={`Se descargará ${restoreArchive ?? ""}, se verificará su SHA-256 y se recuperarán los datos en un directorio aislado.`}
        confirmLabel="Restaurar copia"
        destructive={false}
        loading={restoring}
        onConfirm={handleConfirmRestore}
      />
    </div>
  );
}

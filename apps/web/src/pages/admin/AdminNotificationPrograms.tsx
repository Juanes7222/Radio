import { useEffect, useState, useCallback } from 'react';
import { ConfirmDialog } from '@/components/ui-custom/ConfirmDialog';
import { BellRing, RefreshCw, Search } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useAdminApi } from '@/hooks/useAdminApi';
import type { NotificationProgram } from '@radio/types';

export default function AdminNotificationPrograms() {
  const {
    getNotificationPrograms,
    syncNotificationPrograms,
    updateNotificationProgram,
  } = useAdminApi();

  const [programs, setPrograms] = useState<NotificationProgram[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState<NotificationProgram | null>(null);
  const busy = loading || syncing || actionId !== null;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getNotificationPrograms();
      setPrograms(data);
      setError('');
    } catch {
      setError('No se pudo actualizar la lista. Los datos anteriores pueden haber cambiado.');
    } finally {
      setLoading(false);
    }
  }, [getNotificationPrograms]);

  useEffect(() => {
    let cancelled = false;
    getNotificationPrograms()
      .then((data) => {
        if (!cancelled) setPrograms(data);
      })
      .catch(() => {
        if (!cancelled) setError('No se pudo cargar la lista de programas.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [getNotificationPrograms]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await syncNotificationPrograms();
      await load();
    } catch {
      setError('No se pudo sincronizar con AzuraCast. Inténtalo de nuevo.');
    } finally {
      setSyncing(false);
    }
  };

  const handleUpdate = async (
    program: NotificationProgram,
    patch: { notifiable?: boolean; isDefault?: boolean }
  ) => {
    setActionId(program.id);
    try {
      const updated = await updateNotificationProgram(program.id, patch);
      setPrograms((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setError('');
    } catch {
      setError('No se pudo confirmar el cambio. Actualiza la lista antes de volver a intentarlo.');
    } finally {
      setActionId(null);
      setPending(null);
    }
  };

  const normalizedSearch = search.trim().toLowerCase();
  const filtered = normalizedSearch
    ? programs.filter((program) => program.title.toLowerCase().includes(normalizedSearch))
    : programs;

  const notifiableCount = programs.filter((program) => program.notifiable).length;
  const defaultCount = programs.filter((program) => program.isDefault).length;

  return (
    <div className="space-y-4">
      <ConfirmDialog open={pending !== null} onOpenChange={open => !open && !busy && setPending(null)}
        title="¿Desactivar las notificaciones?"
        description={`Se eliminarán las suscripciones de «${pending?.title}». Volver a activar el programa no las restaurará.`}
        confirmLabel="Desactivar" loading={busy}
        onConfirm={() => pending && void handleUpdate(pending, { notifiable: false })} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-[1_1_20rem]">
          <h1 className="text-2xl font-semibold tracking-tight">Programas notificables</h1>
          {(!loading && !error || programs.length > 0) && (
            <p className="text-sm mt-0.5 text-faint">
              {notifiableCount} notificable{notifiableCount !== 1 ? 's' : ''} · {defaultCount} predeterminado{defaultCount !== 1 ? 's' : ''}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={load}
            disabled={busy}
            className="gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            {error ? 'Reintentar' : 'Actualizar'}
          </Button>
          <Button size="sm" onClick={handleSync} disabled={busy} className="gap-2">
            <BellRing className={`w-4 h-4 ${syncing ? 'animate-pulse' : ''}`} />
            {syncing ? 'Sincronizando...' : 'Sincronizar con AzuraCast'}
          </Button>
        </div>
      </div>

      <details className="text-sm text-muted-foreground">
        <summary className="w-fit cursor-pointer py-2 font-medium text-foreground">Cómo funciona</summary>
        <p className="max-w-prose pb-2">La sincronización añade títulos de AzuraCast y desmarca los que ya no se emiten.
          Los programas notificables aparecen en la app. Los predeterminados se seleccionan en instalaciones nuevas.
          Desactivar un programa elimina sus suscripciones y recordatorios.</p>
      </details>

      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-faint" />
        <Input
          aria-label="Buscar programa" placeholder="Buscar programa…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9 bg-card border-input"
        />
      </div>

      {loading && programs.length === 0 ? (
        <div className="space-y-3">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="h-14 rounded-lg animate-pulse bg-muted" />
          ))}
        </div>
      ) : error && !programs.length ? null : filtered.length === 0 ? (
        <Card className="border-border bg-muted/60">
          <CardContent className="pt-10 pb-10 text-center space-y-3">
            <BellRing className="w-10 h-10 mx-auto text-faint" />
            <p className="text-faint">
              {programs.length === 0
                ? 'Aún no hay programas. Sincroniza con AzuraCast para descubrirlos.'
                : 'Ningún programa coincide con la búsqueda.'}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="divide-y divide-border rounded-xl border border-border bg-card">
          {filtered.map(program => (
            <section key={program.id} className="flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-3" aria-busy={actionId === program.id}>
              <div className="min-w-0 flex-[1_1_16rem]">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-semibold [overflow-wrap:anywhere]">{program.title}</h2>
                    {!program.isProgram && (
                      <Badge variant="secondary" className="text-xs shrink-0">
                        Relleno
                      </Badge>
                    )}
                  </div>
                  <p className="hidden text-xs truncate sm:block text-faint font-mono mt-0.5">
                    {program.titleKey}
                  </p>
                </div>
              <div className="flex flex-wrap items-center gap-x-6">
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <Switch checked={program.notifiable} disabled={busy || !program.isProgram}
                    aria-label={`Notificable · ${program.title}`}
                    onCheckedChange={checked => checked
                      ? void handleUpdate(program, { notifiable: true })
                      : setPending(program)} />
                  Notificable
                </label>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <Switch checked={program.isDefault} disabled={busy || !program.notifiable}
                    aria-label={`Predeterminado · ${program.title}`}
                    onCheckedChange={checked => void handleUpdate(program, { isDefault: checked })} />
                  Predeterminado
                </label>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

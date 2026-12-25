import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { useEffect, useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Mic2, Plus, Trash2, RefreshCw, Copy, Eye, EyeOff, CheckCircle2, ExternalLink } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ConfirmDialog } from '@/components/ui-custom/ConfirmDialog';
import { DjAssignments } from '@/components/admin/DjAssignments';
import { useAdminApi } from '@/hooks/useAdminApi';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import type { Streamer } from '@radio/types';

const STATION_URL = import.meta.env.VITE_STATION_URL || 'http://localhost';

function getStreamersErrorMessage(err: unknown): string {
  const status = (err as { response?: { status?: number } })?.response?.status;
  if (status === 500) {
    return 'Los streamers no están disponibles o la clave API no tiene permisos de administrador.';
  }
  return 'Error al conectar con AzuraCast. Verifica que el servidor esté en línea.';
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };
  return (
    <button onClick={handleCopy} className="text-faint hover:text-primary transition-colors" title="Copiar">
      {copied ? <CheckCircle2 className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
    </button>
  );
}

function InfoRow({ label, value, monospace = false }: { label: string; value: string; monospace?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs shrink-0 text-faint">{label}</span>
      <div className="flex items-center gap-1 min-w-0">
        <span className={`text-xs truncate ${monospace ? 'font-mono' : ''}`}>{value}</span>
        <CopyButton text={value} />
      </div>
    </div>
  );
}

export default function AdminStreaming() {
  const { getStreamers, createStreamer, deleteStreamer } = useAdminApi();
  const { user } = useAdminAuth();

  const [streamers, setStreamers] = useState<Streamer[]>([]);
  const [loading, setLoading] = useState(true);
  const [streamersError, setStreamersError] = useState<string | null>(null);
  const [actionId, setActionId] = useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Streamer | null>(null);
  const [showPasswords, setShowPasswords] = useState<Record<number, boolean>>({});
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({
    streamer_username: '',
    streamer_password: '',
    display_name: '',
    comments: '',
  });
  const [discard, setDiscard] = useState(false);
  const changed = Object.values(formData).some(value => value.trim() !== '');
  useUnsavedChanges('Streaming', changed);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState('');

  const stationId = user?.stationId ?? '';

  const load = useCallback(async () => {
    try {
      const result = await getStreamers().then(
        (data): { ok: true; data: Streamer[] } => ({ ok: true, data: data as Streamer[] }),
        (err): { ok: false; error: string } => ({
          ok: false,
          error: getStreamersErrorMessage(err),
        })
      );
      if (result.ok) {
        setStreamers(result.data as Streamer[]);
        setStreamersError(null);
      } else {
        setStreamersError(result.error);
      }
    } finally {
      setLoading(false);
    }
  }, [getStreamers]);

  const handleRefresh = useCallback(() => {
    setLoading(true);
    setStreamersError(null);
    void load();
  }, [load]);

  useEffect(() => { void load(); }, [load]);

  const clearForm = () => {
    setFormData({ streamer_username: '', streamer_password: '', display_name: '', comments: '' });
    setFormError('');
    setDiscard(false);
    setShowForm(false);
  };

  const requestClose = () => changed ? setDiscard(true) : clearForm();

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.streamer_username || !formData.streamer_password) {
      setFormError('Usuario y contraseña son obligatorios.');
      return;
    }
    setFormLoading(true);
    setFormError('');
    try {
      await createStreamer(formData);
      clearForm();
      await load();
    } catch {
      setFormError('No se pudo crear el DJ. Verifica que el usuario no exista ya.');
    } finally {
      setFormLoading(false);
    }
  };

  const handleDelete = async (id: number) => {
    setPendingDelete(null);
    setActionId(id);
    try {
      await deleteStreamer(id);
      setStreamers((prev) => prev.filter((s) => s.id !== id));
    } finally {
      setActionId(null);
    }
  };

  const togglePassword = (id: number) =>
    setShowPasswords((prev) => ({ ...prev, [id]: !prev[id] }));

  // URL de conexión Icecast
  const icecastHost = STATION_URL.replace(/^https?:\/\//, '').replace(/\/$/, '') || 'localhost';
  const icecastPort = '8000';
  const mountPoint = `/${stationId}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-[1_1_20rem]">
          <h1 className="text-2xl font-semibold tracking-tight">Streaming / DJs</h1>
          <p className="text-sm mt-0.5 text-faint">
            Gestión de streamers y credenciales de transmisión
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleRefresh} disabled={loading} className="gap-2">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </Button>
          <Button size="sm" className="gap-2" aria-expanded={showForm} disabled={formLoading} onClick={() => showForm ? requestClose() : setShowForm(true)}>
            {!showForm && <Plus className="w-4 h-4" />}
            {showForm ? 'Cancelar' : 'Nuevo DJ'}
          </Button>
        </div>
      </div>

      {/* Formulario nuevo DJ */}
      {showForm && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="border-primary/40 bg-muted/60">
            <CardHeader>
              <CardTitle className="text-base">Crear nuevo DJ</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreate} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="dj-name" className="text-xs font-medium">Nombre para mostrar</label>
                    <Input id="dj-name"
                      placeholder="DJ Juanes"
                      value={formData.display_name}
                      onChange={(e) => setFormData((d) => ({ ...d, display_name: e.target.value }))}
                      className="bg-card border-input"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="dj-notes" className="text-xs font-medium">Notas</label>
                    <Input id="dj-notes"
                      placeholder="Programa los miércoles..."
                      value={formData.comments}
                      onChange={(e) => setFormData((d) => ({ ...d, comments: e.target.value }))}
                      className="bg-card border-input"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="dj-user" className="text-xs font-medium">Usuario *</label>
                    <Input id="dj-user"
                      autoComplete="off" required placeholder="dj_juanes"
                      value={formData.streamer_username}
                      onChange={(e) => setFormData((d) => ({ ...d, streamer_username: e.target.value }))}
                      className="font-mono bg-card border-input"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="dj-password" className="text-xs font-medium">Contraseña *</label>
                    <Input id="dj-password"
                      type="password" autoComplete="new-password" required
                      placeholder="••••••••"
                      value={formData.streamer_password}
                      onChange={(e) => setFormData((d) => ({ ...d, streamer_password: e.target.value }))}
                      className="bg-card border-input"
                    />
                  </div>
                </div>
                {formError && (
                  <p role="alert" className="text-sm text-destructive">{formError}</p>
                )}
                <div className="flex gap-2 justify-end pt-1">
                  <Button type="button" variant="ghost" size="sm" disabled={formLoading} onClick={requestClose}>
                    Cancelar
                  </Button>
                  <Button type="submit" size="sm" disabled={formLoading}>
                    {formLoading ? 'Creando...' : 'Crear DJ'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </motion.div>
      )}

      <DjAssignments streamers={streamers} />
      {/* Datos de conexión Icecast */}
      <Card className="border-border bg-muted/60">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Mic2 className="w-4 h-4 text-primary" />
            Datos de conexión para software (BUTT, Mixxx, etc.)
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <InfoRow label="Servidor / Host" value={icecastHost} monospace />
          <InfoRow label="Puerto" value={icecastPort} monospace />
          <InfoRow label="Mount point" value={mountPoint} monospace />
          <InfoRow label="Protocolo" value="Icecast" />
          <p className="text-xs pt-2 text-faint">
            Cada DJ usa su propio usuario y contraseña configurados abajo.
          </p>
        </CardContent>
      </Card>

      {/* Lista de DJs */}
      {streamersError ? (
        <Card className="border-border bg-muted/60">
          <CardContent className="pt-10 pb-10 text-center space-y-3">
            <Mic2 className="w-10 h-10 mx-auto text-faint opacity-50" />
            <p className="text-sm text-faint">{streamersError}</p>
            <Button variant="outline" size="sm" onClick={handleRefresh} className="gap-2">
              <RefreshCw className="w-3 h-3" />
              Reintentar
            </Button>
          </CardContent>
        </Card>
      ) : loading && streamers.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[...Array(3)].map((_, i) => (
            <Card key={i} className="animate-pulse border-border bg-muted/60">
              <CardContent className="pt-6 space-y-3">
                <div className="h-4 rounded bg-muted" />
                <div className="h-3 w-1/2 rounded bg-muted" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : streamers.length === 0 ? (
        <Card className="border-border bg-muted/60">
          <CardContent className="pt-10 pb-10 text-center space-y-3">
            <Mic2 className="w-10 h-10 mx-auto text-faint" />
            <p className="text-faint">No hay DJs configurados.</p>
            <Button size="sm" className="gap-2" onClick={() => setShowForm(true)}>
              <Plus className="w-4 h-4" />
              Agregar DJ
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {streamers.map((s, i) => (
            <motion.div
              key={s.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }}
            >
              <Card className="border-border bg-muted/60">
                <CardContent className="pt-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm truncate">
                        {s.display_name || s.streamer_username}
                      </p>
                      {s.comments && (
                        <p className="text-xs truncate text-faint">
                          {s.comments}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Badge variant={s.is_active ? 'default' : 'secondary'} className="text-xs">
                        {s.is_active ? 'Activo' : 'Inactivo'}
                      </Badge>
                    </div>
                  </div>

                  <div className="p-3 rounded-lg space-y-2 bg-card">
                    <InfoRow label="Usuario" value={s.streamer_username} monospace />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-faint">Contraseña</span>
                      <div className="flex items-center gap-1">
                        <span className={`text-xs font-mono ${!showPasswords[s.id] ? 'tracking-widest' : ''}`}>
                          {showPasswords[s.id] ? s.streamer_password : '••••••••'}
                        </span>
                        <button
                          onClick={() => togglePassword(s.id)}
                          className="text-faint hover:text-primary"
                        >
                          {showPasswords[s.id] ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                        {showPasswords[s.id] && <CopyButton text={s.streamer_password} />}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <a
                      href={`${STATION_URL}/station/1/streamers/${s.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-primary hover:underline flex items-center gap-1"
                    >
                      <ExternalLink className="w-3 h-3" />
                      Editar en AzuraCast
                    </a>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:text-destructive hover:bg-destructive/10 gap-1 text-xs h-7"
                      disabled={actionId === s.id}
                      onClick={() => setPendingDelete(s)}
                    >
                      <Trash2 className="w-3 h-3" />
                      Eliminar
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </div>
      )}

      {/* Asignación de DJs a usuarios del panel */}


      <ConfirmDialog open={discard} onOpenChange={setDiscard} title="¿Descartar el nuevo DJ?"
        description="Se borrarán los datos y la contraseña que escribiste."
        confirmLabel="Descartar" cancelLabel="Seguir editando" onConfirm={clearForm} />
      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title={pendingDelete ? `¿Eliminar al DJ "${pendingDelete.display_name || pendingDelete.streamer_username}"?` : 'Eliminar DJ'}
        description="El DJ perderá el acceso para transmitir. Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        loading={actionId !== null}
        onConfirm={() => pendingDelete && void handleDelete(pendingDelete.id)}
      />
    </div>
  );
}

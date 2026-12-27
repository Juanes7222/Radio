import { toast } from 'sonner';
import { usePanelPreference, usePanelSearch, isFlag } from '@/hooks/usePanelPreference';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { ResponsiveTable } from '@/components/admin/ResponsiveTable';
import { SegmentedControl } from '@/components/admin/SegmentedControl';
import { useIsMobile } from '@/hooks/use-mobile';
import { useEffect, useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  ListMusic, Power, Trash2, RefreshCw, Music2, ExternalLink, Plus, X, Info,
  Copy, CalendarDays, Ellipsis,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ConfirmDialog } from '@/components/ui-custom/ConfirmDialog';
import { useAdminApi } from '@/hooks/useAdminApi';
import { formatDuration } from '@/lib/format';
import type { AdminPlaylist } from '@radio/types';
import { PLAYLIST_ORDERS, PLAYLIST_TYPES } from './playlists/playlistLabels';
import PlaylistDetailDialog from './playlists/PlaylistDetailDialog';
import PlaylistContentDialog from './playlists/PlaylistContentDialog';
import PlaylistScheduleDialog from './playlists/PlaylistScheduleDialog';

const AZURACAST_URL = import.meta.env.VITE_STATION_URL || 'http://localhost';

export default function AdminPlaylists() {
  const { getPlaylists, createPlaylist, togglePlaylist, deletePlaylist, clonePlaylist } = useAdminApi();

  const [search, setSearch] = usePanelSearch('playlists.search');
  const [table, setTable] = usePanelPreference('playlists.table', false, isFlag);
  const mobile = useIsMobile();
  const [playlists, setPlaylists] = useState<AdminPlaylist[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState<number | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    type: 'default',
    is_enabled: true,
    include_in_requests: false,
    order: 'shuffle',
  });
  const changed = !!createForm.name.trim() || createForm.type !== 'default' ||
    !createForm.is_enabled || createForm.include_in_requests || createForm.order !== 'shuffle';
  useUnsavedChanges('Playlists', changed);
  const [discard, setDiscard] = useState(false);
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState('');
  const [pendingDelete, setPendingDelete] = useState<AdminPlaylist | null>(null);
  const [selectedPlaylist, setSelectedPlaylist] = useState<AdminPlaylist | null>(null);
  const [contentPlaylist, setContentPlaylist] = useState<AdminPlaylist | null>(null);
  const [schedulePlaylist, setSchedulePlaylist] = useState<AdminPlaylist | null>(null);

  const [loadFailed, setLoadFailed] = useState(false);

  const load = useCallback(() =>
    getPlaylists()
      .then((data) => {
        setPlaylists(data);
        setLoadFailed(false);
      })
      .catch(() => setLoadFailed(true))
      .finally(() => setLoading(false)),
    [getPlaylists]);

  const handleRefresh = useCallback(() => {
    setLoading(true);
    void load();
  }, [load]);

  useEffect(() => { void load(); }, [load]);

  const handleToggle = async (id: number) => {
    setActionId(id);
    try {
      await togglePlaylist(id);
      toast.success("Estado de la playlist actualizado");
      await load();
    } catch {
      toast.error('No se pudo aplicar el cambio. Revisa tu conexión y permisos.');
    } finally {
      setActionId(null);
    }
  };

  const handleDelete = async (id: number) => {
    setPendingDelete(null);
    setActionId(id);
    try {
      await deletePlaylist(id);
      toast.success("Playlist eliminada");
      await load();
    } catch {
      toast.error('No se pudo aplicar el cambio. Revisa tu conexión y permisos.');
    } finally {
      setActionId(null);
    }
  };

  const handleClone = async (playlist: AdminPlaylist) => {
    setActionId(playlist.id);
    try {
      await clonePlaylist(playlist.id);
      toast.success('Playlist duplicada');
      await load();
    } catch {
      toast.error('No se pudo duplicar la playlist. Revisa tus permisos.');
    } finally {
      setActionId(null);
    }
  };

  const closeForm = () => {
    setShowCreateForm(false);
    setDiscard(false);
    setCreateError('');
    setCreateForm({ name: '', type: 'default', is_enabled: true, include_in_requests: false, order: 'shuffle' });
  };
  const requestClose = () => changed ? setDiscard(true) : closeForm();

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.name.trim()) { setCreateError('El nombre es obligatorio.'); return; }
    setCreateLoading(true);
    setCreateError('');
    try {
      await createPlaylist(createForm);
      toast.success('Playlist creada');
      closeForm();
      setSearch('');
      await load();
    } catch {
      setCreateError('No se pudo crear la playlist. Verifica que tu clave API tenga permisos.');
    } finally {
      setCreateLoading(false);
    }
  };

  const visible = playlists.filter(item => item.name.toLowerCase().includes(search.trim().toLowerCase()));
  const actions = (pl: AdminPlaylist) => (
    <div className="flex flex-wrap items-center gap-1">
      <Button variant="outline" size="sm" onClick={() => setContentPlaylist(pl)}><ListMusic />Contenido</Button>
      <Button variant="outline" size="sm" onClick={() => setSchedulePlaylist(pl)}><CalendarDays />Horario</Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" disabled={actionId !== null} aria-label={`Acciones de ${pl.name}`}><Ellipsis /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setSelectedPlaylist(pl)}><Info />Ver detalles</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void handleToggle(pl.id)}><Power />{pl.is_enabled ? 'Desactivar' : 'Activar'}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void handleClone(pl)}><Copy />Duplicar</DropdownMenuItem>
          <DropdownMenuItem className="text-destructive" onSelect={() => setPendingDelete(pl)}><Trash2 />Eliminar…</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-[1_1_20rem]">
          <h1 className="text-2xl font-semibold tracking-tight">Playlists</h1>
          <p className="text-sm mt-0.5 text-faint">
            {loadFailed ? 'Listado no disponible' : `${playlists.length} playlist${playlists.length !== 1 ? 's' : ''}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleRefresh} disabled={loading} className="gap-2">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </Button>
          <Button size="sm" className="gap-2" disabled={createLoading} onClick={() => showCreateForm ? requestClose() : setShowCreateForm(true)}>
            {showCreateForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            {showCreateForm ? 'Cancelar' : 'Nueva playlist'}
          </Button>
        </div>
      </div>

      {/* Formulario crear playlist */}
      {showCreateForm && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="border-primary/40 bg-muted/60">
            <CardHeader>
              <CardTitle className="text-base">Nueva playlist</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreate} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2 space-y-1">
                    <label htmlFor="new-playlist" className="text-xs font-medium">Nombre *</label>
                    <Input id="new-playlist" required
                      placeholder="Ej: Música cristiana"
                      value={createForm.name}
                      onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
                      className="bg-card border-input"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="playlist-type" className="text-xs font-medium">Tipo</label>
                    <Select
                      value={createForm.type}
                      onValueChange={(v) => setCreateForm((f) => ({ ...f, type: v }))}
                    >
                      <SelectTrigger id="playlist-type" className="w-full bg-card border-input">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(PLAYLIST_TYPES).map(([value, label]) => (
                          <SelectItem key={value} value={value}>{label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="playlist-order" className="text-xs font-medium">Orden de reproducción</label>
                    <Select
                      value={createForm.order}
                      onValueChange={(v) => setCreateForm((f) => ({ ...f, order: v }))}
                    >
                      <SelectTrigger id="playlist-order" className="w-full bg-card border-input">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(PLAYLIST_ORDERS).map(([value, label]) => (
                          <SelectItem key={value} value={value}>{label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="is_enabled"
                      checked={createForm.is_enabled}
                      onChange={(e) => setCreateForm((f) => ({ ...f, is_enabled: e.target.checked }))}
                      className="w-4 h-4"
                    />
                    <label htmlFor="is_enabled" className="text-sm">Activa al crear</label>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="include_requests"
                      checked={createForm.include_in_requests}
                      onChange={(e) => setCreateForm((f) => ({ ...f, include_in_requests: e.target.checked }))}
                      className="w-4 h-4"
                    />
                    <label htmlFor="include_requests" className="text-sm">Permitir solicitudes de oyentes</label>
                  </div>
                </div>
                {createError && <p className="text-xs text-destructive">{createError}</p>}
                <div className="flex gap-2 justify-end">
                  <Button type="button" variant="ghost" size="sm" disabled={createLoading} onClick={requestClose}>Cancelar</Button>
                  <Button type="submit" size="sm" disabled={createLoading}>
                    {createLoading ? 'Creando...' : 'Crear playlist'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </motion.div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Input type="search" aria-label="Buscar playlist" className="max-w-sm" placeholder="Buscar playlist…" value={search} onChange={event => setSearch(event.target.value)} />
        <SegmentedControl<'cards' | 'table'> label="Vista de playlists" value={table ? 'table' : 'cards'}
          onChange={value => setTable(value === 'table')}
          options={[{ value: 'cards', label: 'Tarjetas' }, { value: 'table', label: mobile ? 'Lista' : 'Tabla' }]} />
      </div>
      {loadFailed && !loading ? (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          No se pudieron cargar las playlists. Pulsa Actualizar para volver a intentarlo.
        </p>
      ) : loading && playlists.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(6)].map((_, i) => (
            <Card key={i} className="animate-pulse border-border bg-muted/60">
              <CardContent className="pt-6 space-y-3">
                <div className="h-4 rounded bg-muted" />
                <div className="h-3 w-2/3 rounded bg-muted" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : playlists.length === 0 ? (
        <Card className="border-border bg-muted/60">
          <CardContent className="pt-10 pb-10 text-center space-y-3">
            <ListMusic className="w-10 h-10 mx-auto text-faint" />
            <p className="text-faint">
              No hay playlists configuradas.
            </p>
            <Button variant="outline" size="sm" className="gap-2" asChild>
              <a href={`${AZURACAST_URL}/station/1/playlists`} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="w-4 h-4" />
                Gestionar en AzuraCast
              </a>
            </Button>
          </CardContent>
        </Card>
      ) : visible.length === 0 ? (
        <p role="status">Sin coincidencias. <button className="text-primary underline" onClick={() => setSearch('')}>Limpiar búsqueda</button></p>
      ) : table && mobile ? (
        <div className="divide-y divide-border rounded-xl border border-border bg-card">
          {visible.map(pl => (
            <details className="px-4" key={pl.id}>
              <summary className="cursor-pointer py-3 text-sm font-semibold [overflow-wrap:anywhere]">
                {pl.name}
                <span className="mt-1 block text-xs font-normal tabular-nums text-muted-foreground">
                  <span className={pl.is_enabled ? 'text-success' : ''}>{pl.is_enabled ? 'Activa' : 'Inactiva'}</span>
                  {' · '}{pl.num_songs} canciones · {formatDuration(pl.total_length)}
                </span>
              </summary>
              <div className="pb-3">{actions(pl)}</div>
            </details>
          ))}
        </div>
      ) : table ? (
        <ResponsiveTable label="Playlists" columns={['Nombre', 'Estado', 'Canciones', 'Duración', 'Acciones']}>
          <thead><tr>{['Nombre', 'Estado', 'Canciones', 'Duración', 'Acciones'].map(name =>
            <th key={name} scope="col" className="p-3 text-left">{name}</th>)}</tr></thead>
          <tbody>{visible.map(pl => (
            <tr key={pl.id} className="border-b border-border">
              <th scope="row" className="p-3 text-left">{pl.name}</th>
              <td className="p-3">{pl.is_enabled ? 'Activa' : 'Inactiva'}</td>
              <td className="p-3 tabular-nums">{pl.num_songs}</td><td className="p-3 font-mono tabular-nums">{formatDuration(pl.total_length)}</td>
              <td className="p-3">{actions(pl)}</td>
            </tr>
          ))}</tbody>
        </ResponsiveTable>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
          {visible.map(pl => (
              <Card key={pl.id} className="min-w-0">
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2">
                      <Music2 className="mt-1 size-4 text-primary shrink-0" />
                      <CardTitle className="min-w-0 text-base font-semibold">{pl.name}</CardTitle>
                    </div>
                    <Badge
                      variant="outline"
                      className={pl.is_enabled ? 'shrink-0 border-success/30 text-success' : 'shrink-0 text-muted-foreground'}
                    >
                      {pl.is_enabled ? 'Activa' : 'Inactiva'}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="mt-auto space-y-4">
                  <div className="flex flex-wrap gap-2 text-sm tabular-nums text-muted-foreground">
                    <span>{PLAYLIST_TYPES[pl.type] ?? pl.type}</span>
                    <span>·</span>
                    <span>{pl.num_songs} canciones</span>
                    <span>·</span>
                    <span>{formatDuration(pl.total_length)}</span>
                  </div>
                  {actions(pl)}
                </CardContent>
              </Card>
          ))}
        </div>
      )}

      <ConfirmDialog open={discard} onOpenChange={setDiscard} title="¿Descartar la playlist?"
        description="Perderás los cambios sin guardar." confirmLabel="Descartar"
        cancelLabel="Seguir editando" onConfirm={closeForm} />
      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title={pendingDelete ? `¿Eliminar la playlist "${pendingDelete.name}"?` : 'Eliminar playlist'}
        description="Esta acción no se puede deshacer. Las canciones de la playlist no se eliminarán, solo la configuración."
        confirmLabel="Eliminar"
        loading={actionId !== null}
        onConfirm={() => pendingDelete && void handleDelete(pendingDelete.id)}
      />

      <PlaylistDetailDialog playlist={selectedPlaylist} onClose={() => setSelectedPlaylist(null)} />
      {contentPlaylist && (
        <PlaylistContentDialog
          key={contentPlaylist.id}
          playlist={contentPlaylist}
          onClose={() => setContentPlaylist(null)}
        />
      )}
      {schedulePlaylist && (
        <PlaylistScheduleDialog
          key={schedulePlaylist.id}
          playlist={schedulePlaylist}
          onClose={() => setSchedulePlaylist(null)}
        />
      )}
    </div>
  );
}

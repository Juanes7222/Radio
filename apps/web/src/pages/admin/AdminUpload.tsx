import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { useState, useEffect, useRef, useCallback, useId } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  Upload,
  Music,
  Trash2,
  FileAudio,
  X,
  RefreshCw,
  FolderOpen,
  Files,
  AlertCircle,
  Loader2,
  ScanLine,
  Info,
  ChevronDown,
  ChevronUp,
  FolderTree,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { ConfirmDialog } from '@/components/ui-custom/ConfirmDialog';
import { SegmentedControl } from '@/components/admin/SegmentedControl';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import type { AdminPlaylist, MediaFile } from '@radio/types';
import axios from 'axios';
import { toast } from 'sonner';
import { apiUrl } from '@/config';

type UploadStatus = 'pending' | 'uploading' | 'done' | 'error';
interface QueueItem {
  id: string;
  file: File;
  uploadPath: string;
  status: UploadStatus;
  progress: number;
  error?: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const AUDIO_MIME = new Set([
  'audio/mpeg', 'audio/mp3', 'audio/ogg', 'audio/flac', 'audio/wav',
  'audio/aac', 'audio/x-flac', 'audio/x-wav', 'audio/mp4', 'audio/x-m4a',
  'application/octet-stream',
]);
const AUDIO_EXT = /\.(mp3|ogg|flac|wav|aac|m4a|opus)$/i;
function isAudio(file: File): boolean {
  return AUDIO_MIME.has(file.type) || AUDIO_EXT.test(file.name);
}
function buildUploadPath(file: File, baseFolder: string): string {
  const relativePath = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
  const path = relativePath && relativePath.trim() !== '' ? relativePath : file.name;
  if (baseFolder.trim()) {
    const clean = baseFolder.trim().replace(/\/+$/, '');
    return `${clean}/${path}`;
  }
  return path;
}

const CONCURRENCY = 2;

export default function AdminUpload() {
  const { token } = useAdminAuth();
  const uid = useId();
  const shouldReduceMotion = useReducedMotion();

  const [mode, setMode] = useState<'files' | 'folder'>('files');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const [queue, setQueue] = useState<QueueItem[]>([]);
  const uploads = useRef(new Map<string, AbortController>());
  const stopped = useRef(false);
  useUnsavedChanges('Subir archivos', queue.some(item => item.status !== 'done'));
  useEffect(() => {
    const controllers = uploads.current;
    return () => {
      stopped.current = true;
      controllers.forEach(controller => controller.abort());
    };
  }, []);
  const [isRunning, setIsRunning] = useState(false);
  const [selectedPlaylist, setSelectedPlaylist] = useState('');
  const [baseFolder, setBaseFolder] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const [playlists, setPlaylists] = useState<AdminPlaylist[]>([]);
  const [playlistError, setPlaylistError] = useState(false);
  const [libraryError, setLibraryError] = useState(false);
  const requestId = useRef(0);
  const [recentFiles, setRecentFiles] = useState<MediaFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pendingDeleteFile, setPendingDeleteFile] = useState<MediaFile | null>(null);
  const [isRescanning, setIsRescanning] = useState(false);
  const [sftpOpen, setSftpOpen] = useState(false);

  const authHeaders = { Authorization: `Bearer ${token}` };

  const loadData = useCallback(() => {
    const id = ++requestId.current;
    const headers = { Authorization: `Bearer ${token}` };
    return Promise.allSettled([
      axios.get<AdminPlaylist[]>(apiUrl('/admin-api/station/playlists'), { headers }),
      axios.get<{ rows: MediaFile[] }>(apiUrl('/admin-api/upload/recent'), { headers }),
    ]).then(([lists, files]) => {
      if (id !== requestId.current) return;
      setPlaylistError(lists.status === 'rejected');
      setLibraryError(files.status === 'rejected');
      if (lists.status === 'fulfilled') setPlaylists(lists.value.data.filter(list => list.is_enabled));
      if (files.status === 'fulfilled') setRecentFiles(files.value.data.rows.slice(0, 20));
      setLoadingFiles(false);
    });
  }, [token]);

  const handleRefresh = useCallback(() => {
    setLoadingFiles(true);
    void loadData();
  }, [loadData]);

  useEffect(() => { void loadData(); }, [loadData]);

  const addToQueue = useCallback((files: FileList | File[]) => {
    const arr = Array.from(files).filter(isAudio);
    if (arr.length === 0) { toast.error('No se encontraron archivos de audio válidos.'); return; }
    const items: QueueItem[] = arr.map((file, i) => ({
      id: `${uid}-${Date.now()}-${i}`,
      file,
      uploadPath: buildUploadPath(file, baseFolder),
      status: 'pending',
      progress: 0,
    }));
    setQueue((prev) => [...prev, ...items]);
    toast.success(`${items.length} archivo${items.length > 1 ? 's' : ''} añadido${items.length > 1 ? 's' : ''} a la cola`);
  }, [baseFolder, uid]);

  const handleDragOver = (e: React.DragEvent) => { e.preventDefault(); setIsDragging(true); };
  const handleDragLeave = (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setIsDragging(false); };
  const handleDrop = (e: React.DragEvent) => { e.preventDefault(); setIsDragging(false); if (e.dataTransfer.files.length > 0) addToQueue(e.dataTransfer.files); };
  const openPicker = () => (mode === 'folder' ? folderInputRef : fileInputRef).current?.click();

  const updateItem = (id: string, patch: Partial<QueueItem>) => setQueue((prev) => prev.map((item) => item.id === id ? { ...item, ...patch } : item));

  const uploadOne = async (item: QueueItem): Promise<void> => {
    const controller = new AbortController();
    uploads.current.set(item.id, controller);
    updateItem(item.id, { status: 'uploading', progress: 0, error: undefined });
    const formData = new FormData();
    formData.append('file', item.file);
    formData.append('path', item.uploadPath);
    if (selectedPlaylist) formData.append('playlist', selectedPlaylist);
    try {
      await axios.post(apiUrl('/admin-api/upload'), formData, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
        onUploadProgress: (event) => { if (event.total) updateItem(item.id, { progress: Math.round((event.loaded * 100) / event.total) }); },
      });
      updateItem(item.id, { status: 'done', progress: 100 });
    } catch (err) {
      if (controller.signal.aborted) {
        updateItem(item.id, { status: 'error', progress: 0, error: 'Subida cancelada' });
        return;
      }
      const msg = axios.isAxiosError(err) ? (err.response?.data?.error ?? err.message) : 'Error desconocido';
      updateItem(item.id, { status: 'error', error: msg });
      toast.error('Error al subir ' + item.file.name);
    } finally {
      uploads.current.delete(item.id);
    }
  };

  const handleStartUpload = async (onlyId?: string) => {
    const pending = queue.filter(i => (!onlyId || i.id === onlyId) && (i.status === 'pending' || i.status === 'error'));
    if (pending.length === 0) return;
    stopped.current = false;
    setIsRunning(true);
    let idx = 0;
    const worker = async () => {
      while (!stopped.current && idx < pending.length) {
        await uploadOne(pending[idx++]);
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, pending.length) }, worker));
    setIsRunning(false);
    if (stopped.current) return;
    toast.info('Subidas terminadas. Revisa el estado de cada archivo.');
    void loadData();
  };

  const removeFromQueue = (id: string) => setQueue((prev) => prev.filter((i) => i.id !== id));
  const clearDone = () => setQueue((prev) => prev.filter((i) => i.status !== 'done'));
  const clearAll = () => setQueue([]);

  const qStats = {
    total: queue.length,
    pending: queue.filter((i) => i.status === 'pending').length,
    uploading: queue.filter((i) => i.status === 'uploading').length,
    done: queue.filter((i) => i.status === 'done').length,
    error: queue.filter((i) => i.status === 'error').length,
  };
  const overallProgress = qStats.total > 0 ? Math.round((qStats.done / qStats.total) * 100) : 0;

  const handleDelete = async (uniqueId: string) => {
    setPendingDeleteFile(null);
    setDeletingId(uniqueId);
    try {
      await axios.delete(apiUrl(`/admin-api/upload/${encodeURIComponent(uniqueId)}`), { headers: authHeaders });
      toast.success('Archivo eliminado');
      setRecentFiles((prev) => prev.filter((f) => f.unique_id !== uniqueId));
    } catch { toast.error('No se pudo eliminar el archivo'); } finally { setDeletingId(null); }
  };

  const handleRescan = async () => {
    setIsRescanning(true);
    try {
      await axios.post(apiUrl('/admin-api/upload/rescan'), {}, { headers: authHeaders });
      toast.success('Re-escaneo iniciado en AzuraCast');
      setTimeout(() => void loadData(), 3000);
    } catch { toast.error('No se pudo iniciar el re-escaneo'); } finally { setIsRescanning(false); }
  };

  const statusChip: Record<UploadStatus, string> = {
    pending: 'bg-muted text-muted-foreground border-border',
    uploading: 'bg-info/10 text-info border-info/20',
    done: 'bg-success/10 text-success border-success/20',
    error: 'bg-destructive/10 text-destructive border-destructive/20',
  };
  const statusLabel: Record<UploadStatus, string> = { pending: 'En espera', uploading: 'Subiendo', done: 'Listo', error: 'Error' };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-semibold">Subir archivos</h1>
        <Button variant="outline" size="sm" onClick={() => void handleRescan()} disabled={isRescanning}>
          {isRescanning ? <Loader2 className="animate-spin" /> : <ScanLine />} Volver a escanear
        </Button>
      </header>

      {/* Zona de selección */}
      <Card className="overflow-hidden py-0">
        <CardContent className="space-y-5 p-5 sm:p-6">
          <SegmentedControl
            label="Modo de selección"
            value={mode}
            options={[
              { value: 'files', label: 'Archivos' },
              { value: 'folder', label: 'Carpeta completa' },
            ]}
            onChange={setMode}
          />

          {/* Drop zone — cinta abierta */}
          <div
            role="button"
            tabIndex={0}
            aria-label={mode === 'folder' ? 'Seleccionar una carpeta de audio' : 'Seleccionar archivos de audio'}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={openPicker}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                openPicker();
              }
            }}
            className={`group relative cursor-pointer select-none overflow-hidden rounded-2xl border-2 border-dashed p-8 text-center transition-[transform,border-color,background-color] duration-200 ease-out-expo focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card active:scale-[0.99] ${isDragging ? 'scale-[1.01] border-primary bg-primary/5' : 'border-[hsl(var(--field-edge))] bg-sunken/50 hover:border-primary hover:bg-card'}`}
          >
            <input ref={fileInputRef} type="file" accept="audio/*" multiple className="sr-only" tabIndex={-1} onChange={(e) => e.target.files && addToQueue(e.target.files)} onClick={(e) => { (e.target as HTMLInputElement).value = ''; }} />
            <input ref={folderInputRef} type="file" accept="audio/*" multiple {...({ webkitdirectory: '' } as React.InputHTMLAttributes<HTMLInputElement>)} className="sr-only" tabIndex={-1} onChange={(e) => e.target.files && addToQueue(e.target.files)} onClick={(e) => { (e.target as HTMLInputElement).value = ''; }} />
            <div className="flex flex-col items-center gap-3">
              <span className={`grid h-12 w-12 place-items-center rounded-2xl border bg-card shadow-sm ring-1 ring-border transition-colors ${isDragging ? 'border-primary/30 bg-primary/10' : ''}`}>
                {mode === 'folder' ? <FolderOpen className="h-6 w-6 text-primary" /> : <Upload className="h-6 w-6 text-primary" />}
              </span>
              <div>
                <p className="text-sm font-semibold tracking-tight">{mode === 'folder' ? 'Haz clic para seleccionar una carpeta' : 'Arrastra o selecciona archivos'}</p>
                <p className="mx-auto mt-1 max-w-[52ch] text-sm leading-relaxed text-muted-foreground">{mode === 'folder' ? 'Se preservará la estructura (Artista/Álbum/track.mp3) y se mostrará en la ruta de subida.' : 'MP3, OGG, FLAC, WAV y AAC · Hasta 200 MB por archivo'}</p>
              </div>
            </div>
          </div>

          <div className="grid items-end gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
            <label className="grid gap-2 text-sm">
              <span className="flex items-center gap-2"><FolderTree className="size-4 text-faint" /> Carpeta de destino</span>
              <input type="text" placeholder="Ej. Música/Gospel" value={baseFolder} disabled={isRunning}
                onChange={event => {
                  const folder = event.target.value;
                  setBaseFolder(folder);
                  setQueue(items => items.map(item => item.status === 'pending' || item.status === 'error'
                    ? { ...item, uploadPath: buildUploadPath(item.file, folder) } : item));
                }}
                className="h-9 min-h-11 min-w-0 rounded-md border border-[hsl(var(--field-edge))] bg-sunken px-3 text-sm placeholder:text-faint md:min-h-9" />
            </label>
            <div className="grid min-w-0 gap-2">
              <label htmlFor={uid} className="text-sm">Playlist opcional</label>
              <Select disabled={isRunning} value={selectedPlaylist || 'none'}
                onValueChange={value => setSelectedPlaylist(value === 'none' ? '' : value)}>
                <SelectTrigger id={uid} className="w-full bg-sunken"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sin asignar</SelectItem>
                  {playlists.map(list => (
                    <SelectItem key={list.id} value={String(list.id)}>{list.name} ({list.num_songs})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button onClick={() => void handleStartUpload()} disabled={isRunning || qStats.pending + qStats.error === 0} className="gap-1.5 rounded-full bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.97] transition-transform duration-150 lg:w-52">
              {isRunning ? <><Loader2 className="h-4 w-4 animate-spin" />Subiendo…</> : <><Upload className="h-4 w-4" />Iniciar subida ({qStats.pending + qStats.error})</>}
            </Button>
          </div>
          {playlistError && (
            <div role="status" className="flex flex-wrap items-center gap-2 text-sm text-warning">
              No se pudieron actualizar las playlists.
              <Button variant="outline" size="sm" onClick={handleRefresh} disabled={loadingFiles}>Reintentar</Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Cola */}
      <AnimatePresence>
        {queue.length > 0 && (
          <motion.div initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}>
            <Card className="gap-0 overflow-hidden pb-0">
              <CardHeader className="border-b border-border bg-sunken/40 pb-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <CardTitle className="flex items-center gap-2 text-sm font-semibold tracking-tight"><Files className="h-4 w-4 text-primary" /> Cola de subida <span className="font-mono text-xs font-normal tabular-nums text-faint">· {qStats.done}/{qStats.total} · {overallProgress}%</span></CardTitle>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {qStats.done > 0 && <Badge variant="outline" className="rounded-full border-success/20 bg-success/10 text-success">{qStats.done} listos</Badge>}
                    {qStats.uploading > 0 && <Badge variant="outline" className="rounded-full border-info/20 bg-info/10 text-info">{qStats.uploading} subiendo</Badge>}
                    {qStats.error > 0 && <Badge variant="outline" className="rounded-full border-destructive/20 bg-destructive/10 text-destructive">{qStats.error} errores</Badge>}
                    {qStats.pending > 0 && <Badge variant="outline" className="rounded-full border-border bg-card font-mono text-xs">{qStats.pending} en espera</Badge>}
                    <Button variant="ghost" size="sm" onClick={clearDone} disabled={qStats.done === 0} className="h-7 rounded-full text-xs active:scale-[0.97]">Limpiar listos</Button>
                    <Button variant="ghost" size="sm" onClick={clearAll} disabled={isRunning} className="h-7 rounded-full text-xs active:scale-[0.97]">Limpiar todo</Button>
                  </div>
                </div>
                {(isRunning || qStats.done > 0) && <div className="pt-3"><Progress value={overallProgress} className="h-1.5" /><p className="mt-1 font-mono text-xs tabular-nums text-faint">{qStats.done} / {qStats.total} archivos</p></div>}
              </CardHeader>
              <CardContent className="max-h-[380px] space-y-1.5 overflow-y-auto p-3">
                <AnimatePresence initial={false}>
                  {queue.map((item) => (
                    <motion.div key={item.id} layout={!shouldReduceMotion} initial={shouldReduceMotion ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }} className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-sunken px-3 py-2.5 [&>div]:min-w-32">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-card ring-1 ring-border"><FileAudio className="h-4 w-4 text-faint" /></span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium leading-tight">{item.file.name}</p>
                        <p className="truncate font-mono text-xs tabular-nums text-faint">{item.uploadPath} · {formatBytes(item.file.size)}</p>
                        {item.status === 'uploading' && <Progress value={item.progress} className="mt-1.5 h-1" />}
                        {item.status === 'error' && item.error && <p className="mt-1 flex items-center gap-1 text-xs leading-relaxed text-destructive"><AlertCircle className="h-3 w-3 shrink-0" />{item.error}</p>}
                      </div>
                      <Badge variant="outline" className={`shrink-0 rounded-full border px-2 py-0 text-xs ${statusChip[item.status]}`}>{statusLabel[item.status]}</Badge>
                      {item.status === 'uploading' && <Button variant="ghost" size="sm" onClick={() => uploads.current.get(item.id)?.abort()}>Cancelar</Button>}
                      {item.status === 'error' && <Button variant="ghost" size="sm" disabled={isRunning} onClick={() => void handleStartUpload(item.id)}>Reintentar</Button>}
                      {item.status !== 'uploading' && <button type="button" disabled={isRunning} aria-label={`Quitar ${item.file.name}`} onClick={() => removeFromQueue(item.id)} className="grid h-7 w-7 place-items-center rounded-full text-faint hover:bg-accent hover:text-foreground active:scale-[0.97] transition-colors"><X className="h-3.5 w-3.5" /></button>}
                    </motion.div>
                  ))}
                </AnimatePresence>
              </CardContent>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>

      {/* SFTP — placa plegable */}
      <Card className="gap-0 overflow-hidden py-0">
        <button type="button" aria-expanded={sftpOpen} className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left" onClick={() => setSftpOpen((v) => !v)}>
          <span className="flex items-center gap-2.5">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-info/15 ring-1 ring-info/20"><Info className="h-4 w-4 text-info" /></span>
            <span className="text-sm font-semibold tracking-tight text-foreground">Transferir álbumes por SFTP</span>
          </span>
          {sftpOpen ? <ChevronUp className="h-4 w-4 text-faint" /> : <ChevronDown className="h-4 w-4 text-faint" />}
        </button>
        <AnimatePresence initial={false}>
          {sftpOpen && (
            <motion.div key="sftp-body" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: shouldReduceMotion ? 0 : 0.22, ease: [0.23, 1, 0.32, 1] }} className="overflow-hidden">
              <CardContent className="px-4 pb-4 pt-0">
                <p className="text-sm leading-relaxed text-muted-foreground">Para <strong className="font-semibold text-foreground">cientos de canciones o álbumes completos</strong> usa SFTP directo al servidor. Es más rápido, reanuda y respeta carpetas sin pasar por este backend.</p>
                <div className="mt-3 rounded-xl border border-border bg-sunken p-3 font-mono text-xs leading-relaxed">
                  <div><span className="text-faint">Host:</span> <strong>Dirección de tu servidor</strong></div>
                  <div><span className="text-faint">Puerto:</span> <strong>2022</strong></div>
                  <div><span className="text-faint">Usuario/Contraseña:</span> <em>los que creaste en AzuraCast → Media → SFTP Users</em></div>
                  <div><span className="text-faint">Ruta raíz:</span> <strong>/</strong> (storage de la emisora)</div>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-faint">Tras transferir, pulsa “Volver a escanear” arriba para que AzuraCast procese los archivos.</p>
              </CardContent>
            </motion.div>
          )}
        </AnimatePresence>
      </Card>

      {/* Biblioteca */}
      <Card className="gap-0 overflow-hidden py-0">
        <CardHeader className="flex flex-row items-center justify-between border-b border-border bg-sunken/40 py-3">
          <CardTitle className="flex items-center gap-2 text-sm font-semibold tracking-tight"><Music className="h-4 w-4 text-primary" /> Archivos en la biblioteca</CardTitle>
          <Button variant="ghost" size="icon" aria-label="Actualizar biblioteca" onClick={handleRefresh} disabled={loadingFiles} className="h-8 w-8 rounded-full active:scale-[0.97]"><RefreshCw className={`h-4 w-4 ${loadingFiles ? 'animate-spin' : ''}`} /></Button>
        </CardHeader>
        <CardContent className="space-y-1 p-3">
          {loadingFiles ? Array.from({ length: 4 }).map((_, i) => <div key={i} className="flex items-center gap-3 rounded-xl border border-border bg-sunken p-3"><Skeleton className="h-10 w-10 rounded-lg" /><div className="flex-1 space-y-2"><Skeleton className="h-3 w-2/3" /><Skeleton className="h-2 w-1/3" /></div></div>)
            : libraryError ? (
              <div role="alert" className="flex flex-wrap items-center justify-center gap-3 py-6 text-sm">
                No se pudo cargar la biblioteca.
                <Button size="sm" variant="outline" onClick={handleRefresh}>Reintentar</Button>
              </div>
            ) : recentFiles.length === 0 ? <div className="py-12 text-center"><span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-sunken ring-1 ring-border"><Music className="h-5 w-5 text-faint" /></span><p className="mt-3 text-sm font-medium">Sin archivos aún</p><p className="mx-auto mt-1 max-w-[40ch] text-sm leading-relaxed text-muted-foreground">Sube tu primer audio arriba o usa SFTP. Aparecerá aquí tras el re-escaneo.</p></div>
            : recentFiles.map((file) => (
              <div key={file.unique_id} className="flex items-center gap-3 rounded-xl border border-border bg-sunken px-3 py-2.5 transition-colors hover:bg-card">
                <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-card ring-1 ring-border">
                  {file.links?.art ? <img src={file.links.art} alt="" className="h-full w-full object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} /> : <FileAudio className="h-5 w-5 text-faint" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium leading-tight">{file.title || file.path.split('/').pop()}</p>
                  <p className="flex flex-wrap items-center gap-2 truncate font-mono text-xs tabular-nums text-faint">
                    {file.artist && <span className="truncate text-muted-foreground">{file.artist}</span>}
                    {file.length > 0 && <span>{Math.floor(file.length / 60)}:{String(Math.round(file.length % 60)).padStart(2, '0')}</span>}
                    {file.path.includes('/') && <span className="truncate opacity-60">{file.path.split('/').slice(0, -1).join('/')}</span>}
                  </p>
                </div>
                {file.playlists?.length > 0 && <div className="hidden max-w-[40%] items-center gap-1 sm:flex">{file.playlists.slice(0, 2).map((p) => <span key={p.id} className="truncate rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary ring-1 ring-primary/15">{p.name}</span>)}</div>}
                <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 rounded-full text-faint hover:bg-destructive/10 hover:text-destructive active:scale-[0.97]" aria-label={`Eliminar ${file.title || file.path}`} onClick={() => setPendingDeleteFile(file)} disabled={deletingId === file.unique_id}>
                  {deletingId === file.unique_id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                </Button>
              </div>
            ))}
        </CardContent>
      </Card>

      <ConfirmDialog open={pendingDeleteFile !== null} onOpenChange={(open) => !open && setPendingDeleteFile(null)} title={pendingDeleteFile ? `¿Eliminar "${pendingDeleteFile.title || pendingDeleteFile.path.split('/').pop()}"?` : 'Eliminar archivo'} description="El archivo se eliminará de la biblioteca de AzuraCast. No se puede deshacer." confirmLabel="Eliminar" loading={deletingId !== null} onConfirm={() => pendingDeleteFile && void handleDelete(pendingDeleteFile.unique_id)} />

    </div>
  );
}

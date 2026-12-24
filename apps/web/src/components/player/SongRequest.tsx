import { useState, useEffect, useRef, useCallback, memo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, Music, Send, CheckCircle, AlertCircle, Loader2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import type { UseAzuraCastReturn } from '@/hooks';
import { API_BASE_URL } from '@/config';
import { resolveArtworkUrl } from '@/lib/artwork';

interface SongRequestItem {
  request_id: string;
  request_url: string;
  song: {
    id: string;
    text: string;
    artist: string;
    title: string;
    album: string;
    art: string;
  };
}

interface SongRequestProps {
  isOpen: boolean;
  onClose: () => void;
  requestSong: UseAzuraCastReturn['requestSong'];
}

export const SongRequest = memo(function SongRequest({ isOpen, onClose, requestSong }: SongRequestProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SongRequestItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [requestedSongs, setRequestedSongs] = useState<Set<string>>(new Set());
  const [loadingSong, setLoadingSong] = useState<string | null>(null);
  const [requestStatus, setRequestStatus] = useState<{
    songId: string;
    status: 'success' | 'error';
    message: string;
  } | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  // Buscar canciones
  useEffect(() => {
    const apiBaseUrl = API_BASE_URL;
    const searchSongs = async () => {
      if (searchQuery.length < 3) {
        setSearchResults([]);
        return;
      }

      setIsSearching(true);
      try {
        const response = await fetch(
          `${apiBaseUrl}/api/search?filter=${encodeURIComponent(searchQuery)}`
        );
        if (response.ok) {
          const data = await response.json();
          const allItems: SongRequestItem[] = Array.isArray(data)
            ? data
            : Array.isArray(data?.result)
            ? data.result
            : [];
          const query = searchQuery.toLowerCase();
          const filteredItems = allItems.filter(
            (item) =>
              item.song.title.toLowerCase().includes(query) ||
              item.song.artist.toLowerCase().includes(query) ||
              item.song.text?.toLowerCase().includes(query)
          );
          setSearchResults(filteredItems);
        }
      } catch (err) {
        console.error('Error searching songs:', err);
      } finally {
        setIsSearching(false);
        requestAnimationFrame(() => inputRef.current?.focus());
      }
    };

    const debounceTimer = setTimeout(searchSongs, 500);
    return () => clearTimeout(debounceTimer);
  }, [searchQuery]);

  // Solicitar canción
  const handleRequest = useCallback(async (song: SongRequestItem) => {
    if (requestedSongs.has(song.request_id) || loadingSong === song.request_id) return;

    setLoadingSong(song.request_id);
    const result = await requestSong(song.request_id);
    setLoadingSong(null);

    if (result.success) {
      setRequestedSongs(prev => new Set(prev).add(song.request_id));
      setRequestStatus({
        songId: song.request_id,
        status: 'success',
        message: '¡Canción solicitada con éxito!',
      });
    } else {
      setRequestStatus({
        songId: song.request_id,
        status: 'error',
        message: result.errorMessage,
      });
    }

    setTimeout(() => setRequestStatus(null), 4000);
  }, [requestSong, loadingSong, requestedSongs]);

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent
        className="flex max-h-[85dvh] flex-col gap-0 overflow-hidden border-border bg-background p-0 sm:max-w-md"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          inputRef.current?.focus();
        }}
      >
        {/* Cabecera fija */}
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <Send className="w-5 h-5" />
            Solicitar canción
          </DialogTitle>
          <DialogDescription className="sr-only">
            Busca y solicita una canción para que suene en la radio
          </DialogDescription>
        </DialogHeader>

        {/* Buscador fijo */}
        <div className="px-6 pb-3 shrink-0">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              ref={inputRef}
              aria-label="Buscar canción o artista"
              placeholder="Buscar canción o artista…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="min-h-11 bg-card pl-10"
            />
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            Escribe al menos 3 caracteres • Toca la canción para solicitarla
          </p>
        </div>

        {/* Lista con scroll — ocupa el espacio restante */}
        <div className="flex-1 min-h-0 overflow-y-auto" style={{ touchAction: 'pan-y' }}>
          <div className="px-6 pb-4 space-y-3">
            {isSearching ? (
              // Skeleton loading
              Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3">
                  <Skeleton className="w-12 h-12 rounded-lg" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                </div>
              ))
            ) : searchQuery.length < 3 ? (
              <div className="text-center py-8 text-muted-foreground">
                <Music className="w-12 h-12 mx-auto mb-3 opacity-50" />
                <p>Busca una canción para solicitar</p>
              </div>
            ) : searchResults.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <AlertCircle className="w-12 h-12 mx-auto mb-3 opacity-50" />
                <p>No se encontraron canciones</p>
              </div>
            ) : (
              <AnimatePresence>
                {searchResults.map((item, index) => {
                  const art = resolveArtworkUrl(item.song.art);
                  return (
                  <motion.button
                    type="button"
                    disabled={requestedSongs.has(item.request_id) || loadingSong === item.request_id}
                    key={item.request_id}
                    initial={{ opacity: 0, x: -8, scale: 0.98 }}
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    exit={{ opacity: 0, x: 8, scale: 0.98 }}
                    transition={{ delay: Math.min(index * 0.04, 0.2), duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
                    onClick={() => handleRequest(item)}
                    className={`flex w-full items-center gap-3 p-3 text-left rounded-lg cursor-pointer select-none transition-[transform,background-color,border-color,opacity] duration-150 ease-out will-change-transform ${
                      requestedSongs.has(item.request_id)
                        ? 'bg-green-500/15 border border-green-500/30'
                        : loadingSong === item.request_id
                        ? 'bg-card/60 opacity-70'
                        : 'bg-card/60 hover:bg-muted/70 active:scale-[0.97]'
                    }`}
                  >
                    {/* Carátula mini */}
                    <div className="relative w-12 h-12 rounded-lg overflow-hidden flex-shrink-0">
                      {art ? (
                        <img
                          src={art}
                          alt={item.song.title}
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src = '/default-album-art.png';
                          }}
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-muted">
                          <Music className="w-5 h-5 opacity-50" />
                        </div>
                      )}
                      {/* Overlay de estado sobre la carátula */}
                      {(loadingSong === item.request_id || requestedSongs.has(item.request_id)) && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/40 rounded-lg">
                          {loadingSong === item.request_id ? (
                            <Loader2 className="w-5 h-5 text-white animate-spin" />
                          ) : (
                            <CheckCircle className="w-5 h-5 text-green-400" />
                          )}
                        </div>
                      )}
                    </div>

                    {/* Info */}
                    <div className="flex-1 min-w-0">
                      <p className={`font-medium truncate ${
                        requestedSongs.has(item.request_id) ? 'text-green-400' : ''
                      }`} title={item.song.title}>
                        {item.song.title}
                      </p>
                      <p className="text-sm truncate text-muted-foreground" title={item.song.artist}>
                        {item.song.artist}
                      </p>
                    </div>

                    {/* Indicador de acción */}
                    <div className={`flex-shrink-0 ${
                      requestedSongs.has(item.request_id)
                        ? 'text-green-500'
                        : 'text-muted-foreground'
                    }`}>
                      {requestedSongs.has(item.request_id) ? (
                        <CheckCircle className="w-5 h-5" />
                      ) : loadingSong === item.request_id ? (
                        <Loader2 className="w-5 h-5 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4 opacity-50 group-hover:opacity-100" />
                      )}
                    </div>
                  </motion.button>
                  );
                })}
              </AnimatePresence>
            )}
          </div>
        </div>

        {/* Mensaje de estado — fijo al fondo */}
        <AnimatePresence>
          {requestStatus && (
            <motion.div
              role="status"
              initial={{ opacity: 0, y: 8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
              className={`mx-6 mb-4 mt-1 shrink-0 p-3 rounded-lg flex items-center gap-2 ${
                requestStatus.status === 'success'
                  ? 'bg-green-500/10 text-green-500'
                  : 'bg-red-500/10 text-red-500'
              }`}
            >
              {requestStatus.status === 'success' ? (
                <CheckCircle className="w-5 h-5" />
              ) : (
                <AlertCircle className="w-5 h-5" />
              )}
              <span className="text-sm">{requestStatus.message}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </DialogContent>
    </Dialog>
  );
});

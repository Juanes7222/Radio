import { useState, useEffect, useCallback, type RefObject } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Volume2,
  VolumeX,
  Wifi,
  Settings,
  Heart,
  Share2,
  Send,
  Timer,
  Bell,
  BellOff,
  BookOpen,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MarqueeTitle } from '@/components/player/MarqueeTitle';
import { Slider } from '@/components/ui/slider';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useFavoriteNotify, SLEEP_PRESETS } from '@/hooks';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import type { NowPlayingData, StreamQuality, PlayerState } from '@radio/types';
import { WaveformVisualizer } from './WaveformVisualizer';
import { EmissionQueue } from './EmissionQueue';
import { ReactiveDialHalo } from './ReactiveDialHalo';
import { formatMediaTitle } from '@/lib/formatMedia';
import { resolveArtworkUrl } from '@/lib/artwork';
import { formatTime } from '@/lib/utils';
import { VinylDisc } from '@/components/ui-custom/VinylDisc';
import { ShareModal } from '../ui-custom/SharedModla';
import { BiblePanel } from '../bible/BiblePanel';
import { StationLogo } from '@/components/ui-custom/OptimizedLogo';

interface StationConsoleProps {
  stationData: NowPlayingData | null;
  isLoading: boolean;
  error: string | null;
  playerState: PlayerState;
  analyserRef: RefObject<AnalyserNode | null>;
  hasAnalyser: boolean;
  onTogglePlay: () => void;
  onSetVolume: (v: number) => void;
  onToggleMute: () => void;
  quality: StreamQuality;
  onSetQuality: (q: StreamQuality) => void;
  sleepTimer: { isActive: boolean; display: string; cancel: () => void; start: (minutes: number) => void };
  onShowRequests?: () => void;
}

function PlayIcon() {
  return (
    <div className="relative w-14 h-14 rounded-full bg-primary flex items-center justify-center shadow-signal">
      <svg className="w-6 h-6 text-primary-foreground ml-0.5" fill="currentColor" viewBox="0 0 24 24" aria-hidden>
        <path d="M8 5v14l11-7z" />
      </svg>
    </div>
  );
}

function PauseIcon() {
  return (
    <svg className="w-10 h-10 text-white/80" fill="currentColor" viewBox="0 0 24 24" aria-hidden>
      <rect x="6" y="4" width="4" height="16" rx="1.5" />
      <rect x="14" y="4" width="4" height="16" rx="1.5" />
    </svg>
  );
}

export function StationConsole({
  stationData,
  isLoading,
  error,
  playerState,
  analyserRef,
  hasAnalyser,
  onTogglePlay,
  onSetVolume,
  onToggleMute,
  quality,
  onSetQuality,
  sleepTimer,
  onShowRequests,
}: StationConsoleProps) {
  const [artworkErrorSongId, setArtworkErrorSongId] = useState<string | null>(null);
  const [favoriteSongKeys, setFavoriteSongKeys] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('radio-favorite-songs') || '[]');
    } catch {
      return [];
    }
  });
  const [shareOpen, setShareOpen] = useState(false);
  const [bibleOpen, setBibleOpen] = useState(false);
  const shouldReduceMotion = usePrefersReducedMotion();

  const currentSong = stationData?.now_playing ?? null;
  const songData = currentSong?.song ?? null;
  const { title, artist, isPreaching } = formatMediaTitle(songData?.title ?? '', songData?.artist ?? '');
  const displayArtist = artist || null;
  const artworkLoadFailed = artworkErrorSongId === (songData?.id ?? null);
  const artworkUrl = artworkLoadFailed ? null : resolveArtworkUrl(songData?.art);

  const currentSongKey = (() => {
    const s = stationData?.now_playing?.song;
    if (!s?.title || s.title === 'Unknown') return null;
    return `${s.artist ?? ''}::${s.title}`.toLowerCase();
  })();
  const isFavorite = currentSongKey
    ? favoriteSongKeys.some((k) => k.toLowerCase() === currentSongKey)
    : false;

  const currentSongForNotify = currentSong
    ? { id: currentSong.song?.id ?? '', title: currentSong.song?.title ?? '', artist: currentSong.song?.artist ?? '', art: currentSong.song?.art }
    : null;
  const favoriteNotify = useFavoriteNotify(currentSongForNotify, favoriteSongKeys);

  const isLive = stationData?.live?.is_live ?? false;
  const listeners = stationData?.listeners?.current;
  const hasQueue = Boolean(stationData?.playing_next || stationData?.song_history?.some(entry => entry.song?.id !== songData?.id));

  const toggleFavorite = useCallback(() => {
    if (!currentSongKey) return;
    const next = isFavorite
      ? favoriteSongKeys.filter((k) => k.toLowerCase() !== currentSongKey)
      : [...favoriteSongKeys, currentSongKey];
    localStorage.setItem('radio-favorite-songs', JSON.stringify(next));
    setFavoriteSongKeys(next);
  }, [currentSongKey, isFavorite, favoriteSongKeys]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.defaultPrevented) return;
      const target = event.target;
      if (target instanceof HTMLElement && (
        target.isContentEditable || target.closest('button, a, input, select, textarea, [role="slider"], [tabindex]')
      )) return;

      event.preventDefault();
      if (!event.repeat) onTogglePlay();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onTogglePlay]);

  const progressPct = currentSong && currentSong.duration > 0
    ? Math.min(100, Math.max(0, (currentSong.elapsed / currentSong.duration) * 100))
    : 0;

  return (
    <>
      <ShareModal open={shareOpen} onOpenChange={setShareOpen} stationName={stationData?.station?.name || 'La Voz de la Verdad'} />
      <BiblePanel isOpen={bibleOpen} onClose={() => setBibleOpen(false)} />

      <section
        id="station-console"
        aria-label="Consola de la estación"
        className="relative overflow-hidden border-b border-border/50 flex flex-col min-h-[calc(100dvh-64px)]"
      >
        {/* Ambient background: blurred artwork + ink gradients */}
        <div className="absolute inset-0 bg-background" aria-hidden />
        <div className="absolute inset-0" aria-hidden>
          <AnimatePresence>
            {artworkUrl && (
              <motion.div
                key={artworkUrl}
                initial={false}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.4, ease: [0.23, 1, 0.32, 1] }}
                className="absolute inset-0 scale-125 blur-[42px] opacity-[0.18] ambient-artwork-in"
                style={{ backgroundImage: `url(${artworkUrl})`, backgroundSize: 'cover', backgroundPosition: 'center' }}
              />
            )}
          </AnimatePresence>
          <div className="absolute inset-0 bg-gradient-to-b from-background/50 via-background/70 to-background" />
          <div className="absolute inset-0 hero-glow opacity-60" />
        </div>

        {/* Top meta bar — más baja en mobile */}
        <div className="relative border-b border-border/30 bg-card/20 backdrop-blur-sm">
          <div className="mx-auto max-w-6xl px-4 md:px-6 h-8 md:h-9 flex items-center justify-center text-xs">
            <div className="flex items-center justify-center gap-3">
              <span className="inline-flex items-center gap-1.5 font-mono text-xs tracking-widest uppercase text-muted-foreground">
                <span className={`w-1.5 h-1.5 rounded-full ${playerState.isPlaying ? 'bg-tally animate-pulse' : 'bg-muted-foreground/40'}`} />
                {playerState.isPlaying ? 'Al aire' : 'En espera'}
              </span>
              {stationData && (isLive ? (
                <Badge variant="outline" className="h-5 border-tally/60 bg-tally/10 px-2 text-[11px] uppercase tracking-widest">En vivo</Badge>
              ) : (
                <Badge variant="secondary" className="h-5 px-2 text-[11px] tracking-widest uppercase">AutoDJ</Badge>
              ))}
              {listeners != null && <span className="inline-flex items-center gap-1 text-muted-foreground">
                <Wifi className="w-3 h-3" aria-hidden />
                <span className="font-mono tabular-nums">{listeners}</span> {listeners === 1 ? 'oyente' : 'oyentes'}
              </span>}
            </div>
          </div>
          {/* Signal hairline progress — scaleX for GPU */}
          {currentSong && (
            <div className="h-[2px] w-full bg-border/50 overflow-hidden" aria-hidden>
              <motion.div
                className="h-full bg-primary origin-left will-change-transform"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: progressPct / 100 }}
                transition={{ duration: 1, ease: 'linear' }}
              />
            </div>
          )}
        </div>

        <div className="relative mx-auto flex w-full max-w-[1440px] flex-1 flex-col justify-center px-4 py-6 sm:px-8 md:py-10">
          <div className={`mx-auto grid w-full grid-cols-1 items-center gap-y-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-x-12 ${
            hasQueue ? 'xl:grid-cols-[minmax(0,1.5fr)_minmax(0,2.5fr)_minmax(0,1fr)]' : 'max-w-5xl'
          }`}>
            <div className="flex justify-center lg:col-start-2 lg:row-start-1 lg:self-end">
              <div className="w-40 sm:w-48 lg:w-56 xl:w-64">
                <StationLogo priority className="w-full h-auto" />
              </div>
            </div>

            {/* Dial de luz — firma del rediseño */}
            <div
              className="flex flex-col items-center justify-center gap-8 lg:col-start-1 lg:row-span-2 lg:row-start-1"
            >
              <div className="relative">
                {/* Halo Dial de Luz — único indicador vivo, sin duplicar botón */}
                {playerState.isPlaying && !shouldReduceMotion && (
                  <>
                    {hasAnalyser ? (
                      <ReactiveDialHalo analyserRef={analyserRef} />
                    ) : (
                      <>
                        <motion.div
                          className="absolute -inset-5 rounded-full border border-primary/25 pointer-events-none"
                          animate={{ scale: [1, 1.07, 1], opacity: [0.32, 0.12, 0.32] }}
                          transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                          aria-hidden
                        />
                        <motion.div
                          className="absolute -inset-8 rounded-full border border-primary/10 pointer-events-none"
                          animate={{ scale: [1, 1.05, 1], opacity: [0.16, 0.06, 0.16] }}
                          transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut', delay: 0.4 }}
                          aria-hidden
                        />
                      </>
                    )}
                  </>
                )}

                {/* Anillo de carga sutil */}
                {playerState.isLoading && (
                  <motion.div
                    className="absolute -inset-3 rounded-full border border-primary/60 pointer-events-none"
                    animate={shouldReduceMotion ? undefined : { opacity: [0.6, 0.15, 0.6], scale: [1, 1.04, 1] }}
                    transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                    aria-hidden
                  />
                )}

                {/* Borde sutil */}
                <div className="absolute -inset-2 rounded-full border border-border/30 pointer-events-none" aria-hidden />
                <div className="absolute -inset-5 rounded-full border border-border/10 pointer-events-none hidden md:block" aria-hidden />

                <button
                  type="button"
                  onClick={onTogglePlay}
                  className="station-dial relative rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  aria-label={playerState.isPlaying ? 'Pausar reproducción' : playerState.isLoading ? 'Cancelar conexión' : 'Reproducir emisora'}
                >
                  {artworkUrl && (
                    <div
                      className="absolute -inset-4 rounded-full blur-2xl opacity-30 pointer-events-none hidden md:block"
                      style={{ backgroundImage: `url(${artworkUrl})`, backgroundSize: 'cover' }}
                      aria-hidden
                    />
                  )}

                  <div
                    data-spinning={playerState.isPlaying && !playerState.isLoading}
                    className="player-disc relative size-[clamp(11rem,26svh,15rem)] lg:size-[min(30vw,45vh,24rem)] xl:size-[min(25vw,45vh,23rem)] rounded-full overflow-hidden shadow-console ring-1 ring-white/10"
                  >
                    {artworkUrl ? (
                      <img
                        src={artworkUrl}
                        alt={songData?.album ? `Carátula de ${songData.album}` : 'Carátula del programa actual'}
                        className="w-full h-full object-cover"
                        loading="eager"
                        decoding="async"
                        onError={() => songData?.id && setArtworkErrorSongId(songData.id)}
                      />
                    ) : (
                      <VinylDisc />
                    )}
                    <div className="absolute inset-0 rounded-full vinyl-groove-overlay pointer-events-none" aria-hidden />
                    {/* Spindle */}
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none" aria-hidden>
                      <div className="w-7 h-7 rounded-full bg-background/90 border border-white/10 flex items-center justify-center shadow-sm">
                        <div className="w-1.5 h-1.5 rounded-full bg-primary/70" />
                      </div>
                    </div>
                  </div>

                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-full" aria-hidden>
                    <div
                      className={`absolute inset-0 rounded-full bg-background/25 transition-opacity duration-150 ease-out ${playerState.isPlaying ? 'opacity-0' : 'opacity-100'}`}
                    />
                    {!playerState.isLoading && !playerState.isPlaying && <PlayIcon />}
                    {!playerState.isLoading && playerState.isPlaying && (
                      <div className="station-dial-pause relative">
                        <PauseIcon />
                      </div>
                    )}
                  </div>
                  {playerState.isLoading && (
                    <div className="absolute inset-0 flex items-center justify-center" aria-hidden>
                      <div className="w-10 h-10 border-[3px] border-white/20 border-t-white rounded-full animate-spin" />
                    </div>
                  )}
                </button>
              </div>

              {sleepTimer.isActive && (
                <motion.div
                  initial={shouldReduceMotion ? false : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                  className="flex items-center gap-2 text-xs text-amber-500 bg-amber-500/10 border border-amber-500/20 px-3 py-1.5 rounded-full"
                  role="status"
                  aria-live="polite"
                >
                  <Timer className="w-4 h-4" aria-hidden />
                  <span>Apagado en {sleepTimer.display}</span>
                  <button onClick={sleepTimer.cancel} className="text-xs underline underline-offset-2 hover:opacity-80 ml-1">Cancelar</button>
                </motion.div>
              )}
              <p className="hidden text-xs font-mono tracking-widest uppercase text-muted-foreground lg:block">
                Espacio para {playerState.isPlaying ? 'pausar' : 'reproducir'}
              </p>
            </div>

            {/* Metadata — centrado, compacto en mobile */}
            <div
              className="flex min-w-0 flex-col items-center gap-3 text-center lg:col-start-2 lg:row-start-2 lg:self-start"
            >
              <div
                key={isLoading ? 'loading' : songData?.id ?? 'no-info'}
                className={`space-y-3 flex flex-col items-center w-full ${isLoading ? '' : 'player-content-reveal'}`}
              >
                {isLoading ? (
                  <div className="space-y-3 w-full flex flex-col items-center">
                    <div className="h-9 w-3/4 rounded-lg bg-muted animate-shimmer relative overflow-hidden">
                      <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/10 to-transparent animate-shimmer" aria-hidden />
                    </div>
                    <div className="h-4 w-1/2 rounded-full bg-muted/70 animate-shimmer relative overflow-hidden">
                      <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/10 to-transparent animate-shimmer" aria-hidden />
                    </div>
                    <div className="h-4 w-24 rounded-full bg-muted/50 animate-pulse" />
                  </div>
                ) : (
                  <>
                    {isPreaching && (
                      <span className="inline-flex text-xs font-bold uppercase tracking-widest text-primary border border-primary/30 rounded-full px-3 py-1">
                        Prédica
                      </span>
                    )}
                    <MarqueeTitle
                      text={title || 'La Voz de la Verdad'}
                      className="font-display text-[clamp(2.1rem,1.4rem+2.4vw,3.5rem)] [overflow-wrap:anywhere] font-normal leading-[1.05] tracking-tight text-foreground text-center"
                    />
                    <p className="text-base text-muted-foreground [overflow-wrap:anywhere] sm:text-lg">
                      {displayArtist || 'Radio cristiana · Cartago, Colombia'}
                    </p>
                    {currentSong?.playlist && (
                      <span className="max-w-full truncate text-xs text-muted-foreground font-mono text-center">
                        {currentSong.playlist}
                      </span>
                    )}
                  </>
                )}
              </div>

              {/* Waveform — sin caja: solo las barras y el progreso */}
              <div className="w-full">
                <div className="px-3 pt-2 md:pt-3">
                  <WaveformVisualizer analyserNode={analyserRef} isPlaying={playerState.isPlaying && !playerState.isLoading} />
                </div>
                {currentSong && (
                  <div className="px-3 pb-2 md:pb-3 pt-1.5 md:pt-2">
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums text-muted-foreground mb-1">
                      <span>{formatTime(currentSong.elapsed)}</span>
                      <span>{formatTime(currentSong.duration)}</span>
                    </div>
                    <div className="h-1 bg-muted rounded-full overflow-hidden" role="progressbar" aria-valuenow={Math.round(progressPct)} aria-valuemin={0} aria-valuemax={100} aria-label="Progreso de la canción">
                      <motion.div
                        className="h-full bg-primary rounded-full origin-left will-change-transform"
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: progressPct / 100 }}
                        transition={{ duration: 1, ease: 'linear' }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Toolbar — centrada, sin duplicar play */}
              <div className="flex w-full flex-wrap items-center justify-center gap-2">
                {/* Volume */}
                <div className="flex items-center gap-1 rounded-full border-border sm:border sm:bg-card sm:pr-3">
                  <Button variant="ghost" size="icon" className="size-11 rounded-full max-sm:border max-sm:border-border max-sm:bg-card" onClick={onToggleMute} aria-label={playerState.isMuted || playerState.volume === 0 ? 'Activar sonido' : 'Silenciar'}>
                    {playerState.isMuted || playerState.volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </Button>
                  <div className="hidden w-16 sm:block">
                    <Slider
                      value={[playerState.isMuted ? 0 : playerState.volume]}
                      onValueChange={([v]) => onSetVolume(v ?? 0)}
                      max={100}
                      step={1}
                      aria-label="Volumen"
                    />
                  </div>
                  <span className="hidden sm:inline text-xs font-mono tabular-nums text-muted-foreground w-7 text-right">
                    {playerState.isMuted ? 0 : Math.round(playerState.volume)}%
                  </span>
                </div>

                <div className="contents">
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button variant="outline" size="icon" className="rounded-full border-border bg-card" onClick={() => setBibleOpen(true)} aria-label="Abrir Biblia">
                          <BookOpen className="w-4 h-4" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Biblia</TooltipContent>
                    </Tooltip>
                  </TooltipProvider>

                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className={`rounded-full ${favoriteNotify.isEnabled ? 'text-primary' : ''}`}
                          onClick={() => favoriteNotify.isEnabled ? favoriteNotify.disable() : favoriteNotify.enable()}
                          aria-label={favoriteNotify.isEnabled ? 'Desactivar aviso de favoritas' : 'Activar aviso de favoritas'}
                          aria-pressed={favoriteNotify.isEnabled}
                        >
                          {favoriteNotify.isEnabled ? <Bell className="w-4 h-4 fill-current" /> : <BellOff className="w-4 h-4" />}
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>{favoriteNotify.isEnabled ? 'Aviso de favoritas activo' : 'Activar aviso'}</TooltipContent>
                    </Tooltip>
                  </TooltipProvider>

                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className={`rounded-full ${isFavorite ? 'text-primary' : ''}`}
                          onClick={toggleFavorite}
                          disabled={!currentSongKey}
                          aria-label={isFavorite ? 'Quitar de favoritos' : 'Añadir a favoritos'}
                          aria-pressed={isFavorite}
                        >
                          <Heart className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>{!currentSongKey ? 'Sin canción activa' : isFavorite ? 'Quitar de favoritos' : 'Añadir a favoritos'}</TooltipContent>
                    </Tooltip>
                  </TooltipProvider>

                  <Button variant="ghost" size="icon" className="rounded-full" onClick={() => setShareOpen(true)} aria-label="Compartir emisora">
                    <Share2 className="w-4 h-4" />
                  </Button>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="icon" className="rounded-full border-border bg-card" aria-label="Ajustes de reproducción">
                        <Settings className="w-4 h-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-56">
                      <DropdownMenuItem disabled className="text-xs text-muted-foreground">Calidad del stream</DropdownMenuItem>
                      {(['64', '128', '320'] as StreamQuality[]).map((q) => (
                        <DropdownMenuItem key={q} onClick={() => onSetQuality(q)} className={quality === q ? 'bg-primary/10 text-primary font-medium' : ''}>
                          {q} kbps {quality === q && '✓'}
                        </DropdownMenuItem>
                      ))}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem disabled className="text-xs text-muted-foreground"><Timer className="w-3 h-3 mr-1" /> Apagado automático</DropdownMenuItem>
                      {sleepTimer.isActive ? (
                        <DropdownMenuItem onClick={sleepTimer.cancel} className="text-amber-600 dark:text-amber-500">Cancelar ({sleepTimer.display})</DropdownMenuItem>
                      ) : (
                        SLEEP_PRESETS.map((min) => (
                          <DropdownMenuItem key={min} onClick={() => sleepTimer.start(min)}>En {min} min</DropdownMenuItem>
                        ))
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>

                  <Button onClick={onShowRequests} className="w-full rounded-full gap-2 bg-primary sm:w-auto text-primary-foreground hover:bg-primary/90" size="sm">
                    <Send className="w-4 h-4" aria-hidden />
                    <span>Pedir canción</span>
                  </Button>
                </div>
              </div>

              {error && (
                <p className="text-sm text-muted-foreground" role="status">
                  No pudimos actualizar la información de la emisora.
                </p>
              )}
            </div>

            <EmissionQueue stationData={stationData} currentSongId={songData?.id ?? null} />
          </div>
        </div>
      </section>
    </>
  );
}

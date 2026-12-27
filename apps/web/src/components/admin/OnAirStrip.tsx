import { useStationStatus, useTrackTime } from '@/hooks/useStationStatus';
import { formatClock } from '@/lib/format';

interface OnAirStripProps {
  /** Mobile variant: signal dot + status word only. */
  compact?: boolean;
}

/**
 * Persistent broadcast-state readout for the admin topbar.
 * The tally light is red only while a streamer is live; the amber light
 * marks automated programming. A hairline progress bar tracks the song.
 */
export function OnAirStrip({ compact = false }: OnAirStripProps) {
  const { nowPlaying, loading, failed, isOnline } = useStationStatus();

  const song = nowPlaying?.now_playing?.song;
  const isLive = nowPlaying?.live?.is_live ?? false;
  const streamerName = nowPlaying?.live?.streamer_name;
  const { elapsed, duration, progress } = useTrackTime();
  const offline = isOnline === false;
  const stateLabel = offline ? 'Sin señal' : failed
    ? nowPlaying ? 'Sin actualizar' : 'Sin datos'
    : isLive ? 'En vivo' : loading && !nowPlaying ? 'Conectando' : song ? 'Al aire' : 'Sin datos';

  return (
    <div
      role="status"
      aria-live="off"
      aria-label={`Estado de la transmisión: ${stateLabel}`}
      title={song ? `${song.title} — ${song.artist ?? ''}` : undefined}
      className="relative flex h-9 min-w-0 items-center gap-2.5 overflow-hidden rounded-md border border-border bg-sunken px-3"
    >
      {/* Signal light */}
      <span
        aria-hidden
        className={
          offline ? 'size-2 shrink-0 rounded-full bg-destructive' : failed ? 'size-2 shrink-0 rounded-full bg-warning' : isLive
            ? 'h-2 w-2 shrink-0 rounded-full bg-tally animate-tally'
            : loading && !nowPlaying
              ? 'h-2 w-2 shrink-0 animate-pulse rounded-full bg-muted-foreground/50'
              : song
                ? 'h-2 w-2 shrink-0 rounded-full bg-primary'
                : 'h-2 w-2 shrink-0 rounded-full bg-faint/40'
        }
      />

      <span
        className={`shrink-0 text-xs font-semibold ${
          offline || failed ? 'text-warning' : isLive ? 'text-foreground' : 'text-primary'
        }`}
      >
        <span className="hidden lg:inline">Estación · </span>{stateLabel}
      </span>

      {!compact && !offline && !failed && (
        <>
          {isLive ? (
            <span className="hidden truncate text-xs sm:block font-medium text-foreground">
              {streamerName || 'Streamer'}
            </span>
          ) : song ? (
            <span className="hidden sm:block max-w-[150px] truncate text-xs font-medium text-foreground lg:max-w-[240px]">
              {song.title || 'Sin título'}
            </span>
          ) : null}

          {!isLive && song && duration > 0 && (
            <span className="ml-auto hidden shrink-0 font-mono text-[11px] tabular-nums text-faint md:inline">
              {formatClock(elapsed)} / {formatClock(duration)}
            </span>
          )}
        </>
      )}

      {/* Song progress hairline */}
      {!compact && !offline && !failed && !isLive && song && duration > 0 && (
        <span aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-border">
          <span
            className="block h-full bg-primary origin-left transition-transform duration-1000 ease-linear motion-reduce:transition-none"
            style={{ transform: `scaleX(${progress})` }}
          />
        </span>
      )}
    </div>
  );
}

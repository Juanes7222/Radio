import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { State, usePlaybackState } from 'react-native-track-player';
import { useAzuraCast } from '@radio/api';
import { BACKEND_URL } from '@/constants/api';
import { formatMediaTitle } from '@/lib/formatMedia';
import { markNowPlayingEvent } from '@/lib/perf';
import { useArtworkPreference } from './useArtworkPreference';
import { useAudioPlayer } from './useAudioPlayer';
import { useFacebookLive } from './useFacebookLive';
import { useProgramNotify } from './useProgramNotify';
import { useSleepTimer } from './useSleepTimer';
import { useStreamQuality } from './useStreamQuality';

function useStationPlayback(suspended: boolean, offline: boolean, playerReady: boolean) {
  const [appActive, setAppActive] = useState(AppState.currentState !== 'background');
  const { state } = usePlaybackState();
  const { liveUrl } = useFacebookLive();
  const { showArtwork, setShowArtwork } = useArtworkPreference();

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setAppActive(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  const { data: stationData, isLoading, error, getStreamUrl, refresh } = useAzuraCast({
    apiBaseUrl: BACKEND_URL,
    pollInterval: 5000,
    enabled: !suspended && !offline && (appActive || state === State.Playing || state === State.Buffering || state === State.Loading),
  });
  useEffect(() => {
    if (stationData) markNowPlayingEvent();
  }, [stationData]);

  const currentSong = stationData?.now_playing?.song;
  const songId = currentSong?.id;
  const songTitle = currentSong?.title ?? '';
  const songArtist = currentSong?.artist ?? '';
  const songArtwork = currentSong?.art;
  const song = useMemo(() => songId === undefined ? undefined : {
    id: songId, title: songTitle, artist: songArtist, art: songArtwork,
  }, [songId, songTitle, songArtist, songArtwork]);
  const { title, artist, isPreaching } = useMemo(
    () => formatMediaTitle(songTitle, songArtist),
    [songTitle, songArtist],
  );
  const artworkUri = showArtwork ? song?.art || null : null;
  const hasStationData = stationData !== null;
  const isLive = stationData?.live?.is_live === true;
  const streamerName = stationData?.live?.streamer_name ?? null;
  const presenterArtwork = showArtwork ? stationData?.live?.art || null : null;
  const playedAt = stationData?.now_playing?.played_at;
  const duration = stationData?.now_playing?.duration;
  // Listener counts and server elapsed time don't affect either player surface.
  const data = useMemo(() => hasStationData ? {
    live: { is_live: isLive, streamer_name: streamerName, art: presenterArtwork },
    now_playing: playedAt === undefined || duration === undefined ? undefined : { played_at: playedAt, duration },
  } : null, [hasStationData, isLive, streamerName, presenterArtwork, playedAt, duration]);

  const mounts = stationData?.station.mounts;
  const has64 = mounts?.some((mount) => mount.bitrate === 64) ?? false;
  const has128 = mounts?.some((mount) => mount.bitrate === 128) ?? false;
  const has320 = mounts?.some((mount) => mount.bitrate === 320) ?? false;
  const availableQualities = useMemo(() => {
    const supported = { '64': has64, '128': has128, '320': has320 };
    return (['64', '128', '320'] as const).filter((quality) => supported[quality]);
  }, [has64, has128, has320]);
  const { quality, setQuality } = useStreamQuality(availableQualities);
  const streamUrl = liveUrl || suspended ? '' : getStreamUrl(quality);
  const audio = useAudioPlayer({ streamUrl, state, title, artist, artwork: artworkUri });
  const { pause } = audio;

  useEffect(() => {
    if (playerReady && (liveUrl || suspended)) void pause(suspended);
  }, [liveUrl, pause, playerReady, suspended]);

  const sleepTimer = useSleepTimer(pause);
  const { exactAlarmGranted } = useProgramNotify();

  return useMemo(() => ({
    data, isLoading, error, refresh, song, title, artist, isPreaching, artworkUri, showArtwork, setShowArtwork,
    availableQualities, quality, setQuality,
    streamUrl, audio, liveUrl, sleepTimer, exactAlarmGranted, offline,
  }), [
    data, isLoading, error, refresh, song, title, artist, isPreaching, artworkUri, showArtwork, setShowArtwork,
    availableQualities, quality, setQuality, streamUrl, audio, liveUrl, sleepTimer,
    exactAlarmGranted, offline,
  ]);
}

const StationPlayerContext = createContext<ReturnType<typeof useStationPlayback> | null>(null);

interface StationPlayerProviderProps {
  children: ReactNode;
  suspended: boolean;
  offline: boolean;
  playerReady: boolean;
}

export function StationPlayerProvider({ children, suspended, offline, playerReady }: StationPlayerProviderProps) {
  const player = useStationPlayback(suspended, offline, playerReady);
  return <StationPlayerContext.Provider value={player}>{children}</StationPlayerContext.Provider>;
}

export function useStationPlayer() {
  const player = useContext(StationPlayerContext);
  if (!player) throw new Error('StationPlayerProvider is required');
  return player;
}

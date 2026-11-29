import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { State, usePlaybackState } from 'react-native-track-player';
import { useAzuraCast } from '@radio/api';
import { BACKEND_URL } from '@/constants/api';
import { formatMediaTitle } from '@/lib/formatMedia';
import { markNowPlayingEvent } from '@/lib/perf';
import { useAudioPlayer } from './useAudioPlayer';
import { useFacebookLive } from './useFacebookLive';
import { useProgramNotify } from './useProgramNotify';
import { useSleepTimer } from './useSleepTimer';
import { useStreamQuality } from './useStreamQuality';

function useStationPlayback() {
  const [appActive, setAppActive] = useState(AppState.currentState !== 'background');
  const { state } = usePlaybackState();
  const { liveUrl } = useFacebookLive();

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setAppActive(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  const { data, isLoading, error, getStreamUrl, refresh } = useAzuraCast({
    apiBaseUrl: BACKEND_URL,
    pollInterval: 5000,
    enabled: appActive || state === State.Playing || state === State.Buffering || state === State.Loading,
  });
  useEffect(() => {
    if (data) markNowPlayingEvent();
  }, [data]);

  const song = data?.now_playing?.song;
  const { title, artist, isPreaching } = formatMediaTitle(song?.title ?? '', song?.artist ?? '');
  const artworkUri = song?.art || null;
  const mounts = data?.station.mounts;
  const availableQualities = useMemo(() => {
    const bitrates = new Set(mounts?.map((mount) => mount.bitrate));
    return (['64', '128', '320'] as const).filter((quality) => bitrates.has(Number(quality)));
  }, [mounts]);
  const { quality, setQuality } = useStreamQuality(availableQualities);
  const streamUrl = liveUrl ? '' : getStreamUrl(quality);
  const audio = useAudioPlayer({ streamUrl, state, title, artist, artwork: artworkUri });
  const { pause } = audio;

  useEffect(() => {
    if (liveUrl) void pause();
  }, [liveUrl, pause]);

  const sleepTimer = useSleepTimer(pause);
  const { exactAlarmGranted } = useProgramNotify();

  return {
    data, isLoading, error, refresh, song, title, artist, isPreaching, artworkUri,
    availableQualities, quality, setQuality,
    streamUrl, audio, liveUrl, sleepTimer, exactAlarmGranted,
  };
}

const StationPlayerContext = createContext<ReturnType<typeof useStationPlayback> | null>(null);

export function StationPlayerProvider({ children }: { children: ReactNode }) {
  const player = useStationPlayback();
  return <StationPlayerContext.Provider value={player}>{children}</StationPlayerContext.Provider>;
}

export function useStationPlayer() {
  const player = useContext(StationPlayerContext);
  if (!player) throw new Error('StationPlayerProvider is required');
  return player;
}

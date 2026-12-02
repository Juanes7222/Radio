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

function useStationPlayback(suspended: boolean, offline: boolean) {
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
    enabled: !suspended && !offline && (appActive || state === State.Playing || state === State.Buffering || state === State.Loading),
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
  const streamUrl = liveUrl || suspended ? '' : getStreamUrl(quality);
  const audio = useAudioPlayer({ streamUrl, state, title, artist, artwork: artworkUri });
  const { pause } = audio;

  useEffect(() => {
    if (liveUrl || suspended) void pause(suspended);
  }, [liveUrl, pause, suspended]);

  const sleepTimer = useSleepTimer(pause);
  const { exactAlarmGranted } = useProgramNotify();

  return {
    data, isLoading, error, refresh, song, title, artist, isPreaching, artworkUri,
    availableQualities, quality, setQuality,
    streamUrl, audio, liveUrl, sleepTimer, exactAlarmGranted, offline,
  };
}

const StationPlayerContext = createContext<ReturnType<typeof useStationPlayback> | null>(null);

export function StationPlayerProvider({ children, suspended, offline }: { children: ReactNode; suspended: boolean; offline: boolean }) {
  const player = useStationPlayback(suspended, offline);
  return <StationPlayerContext.Provider value={player}>{children}</StationPlayerContext.Provider>;
}

export function useStationPlayer() {
  const player = useContext(StationPlayerContext);
  if (!player) throw new Error('StationPlayerProvider is required');
  return player;
}

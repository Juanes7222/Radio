import { useState, useEffect, useRef, useCallback } from 'react';
import TrackPlayer, { Event, State } from 'react-native-track-player';
import { initTrackPlayer } from '../service';

const RECONNECT_DELAYS = [3000, 5000, 10000, 20000, 30000];
const CONNECTION_ERROR = 'No se pudo conectar con la emisora. Intenta de nuevo.';

interface UseAudioPlayerProps {
  streamUrl: string;
  state: State | undefined;
  title?: string;
  artist?: string;
  artwork?: string | null;
}

export function useAudioPlayer({ streamUrl, state, title, artist, artwork }: UseAudioPlayerProps) {
  const streamRef = useRef(streamUrl);
  const metadataRef = useRef({ title, artist, artwork });
  const intendsToPlay = useRef(false);
  const commandId = useRef(0);
  const queue = useRef(Promise.resolve());
  const retries = useRef(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stableTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [isConnecting, setIsConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reconnectAttempt, setReconnectAttempt] = useState(0);
  const isPlaying = state === State.Playing;
  const isBuffering = isConnecting || state === State.Loading || state === State.Buffering;

  const clearTimers = useCallback(() => {
    if (retryTimer.current) clearTimeout(retryTimer.current);
    if (stableTimer.current) clearTimeout(stableTimer.current);
    retryTimer.current = null;
    stableTimer.current = null;
  }, []);

  const startStream = useCallback((): Promise<void> => {
    const id = ++commandId.current;
    const url = streamRef.current;
    const run = queue.current.then(async () => {
      if (id !== commandId.current || !intendsToPlay.current || !url) return;
      await initTrackPlayer();
      if (id !== commandId.current) return;
      await TrackPlayer.reset();
      if (id !== commandId.current) return;
      const metadata = metadataRef.current;
      await TrackPlayer.add({
        url,
        title: metadata.title || 'La Voz de la Verdad',
        artist: metadata.artist || 'En vivo',
        artwork: metadata.artwork || undefined,
        isLiveStream: true,
      });
      if (id === commandId.current) await TrackPlayer.play();
    }).catch((cause: unknown) => {
      if (id === commandId.current) throw cause;
    });
    queue.current = run.catch(() => {});
    return run;
  }, []);

  const scheduleReconnect = useCallback(function scheduleRetry() {
    if (!intendsToPlay.current || retryTimer.current) return;
    if (stableTimer.current) clearTimeout(stableTimer.current);

    const delay = RECONNECT_DELAYS[retries.current];
    if (delay === undefined || !streamRef.current) {
      intendsToPlay.current = false;
      setReconnectAttempt(0);
      setIsConnecting(false);
      setError(CONNECTION_ERROR);
      return;
    }

    retries.current += 1;
    setReconnectAttempt(retries.current);
    setIsConnecting(true);
    retryTimer.current = setTimeout(() => {
      retryTimer.current = null;
      void startStream().catch(scheduleRetry);
    }, delay);
  }, [startStream]);

  const play = useCallback(async () => {
    if (!streamRef.current) return;
    clearTimers();
    intendsToPlay.current = true;
    retries.current = 0;
    setError(null);
    setReconnectAttempt(0);
    setIsConnecting(true);
    await startStream().catch(scheduleReconnect);
  }, [clearTimers, scheduleReconnect, startStream]);

  const cancelPlayback = useCallback(() => {
    commandId.current += 1;
    intendsToPlay.current = false;
    retries.current = 0;
    clearTimers();
    setIsConnecting(false);
    setError(null);
    setReconnectAttempt(0);
  }, [clearTimers]);

  const pause = useCallback(async () => {
    cancelPlayback();
    const run = queue.current.then(() => TrackPlayer.stop()).catch(() => {});
    queue.current = run;
    await run;
  }, [cancelPlayback]);

  const toggle = useCallback(async () => {
    if (intendsToPlay.current && (state !== State.Paused || isConnecting)) await pause();
    else await play();
  }, [isConnecting, pause, play, state]);

  useEffect(() => {
    metadataRef.current = { title, artist, artwork };
    if (!isPlaying) return;
    void TrackPlayer.updateNowPlayingMetadata({
      title: title || 'La Voz de la Verdad',
      artist: artist || 'En vivo',
      artwork: artwork || undefined,
    }).catch(() => {});
  }, [title, artist, artwork, isPlaying]);

  useEffect(() => {
    const previousUrl = streamRef.current;
    streamRef.current = streamUrl;
    if (previousUrl !== streamUrl && streamUrl && intendsToPlay.current) void play();
  }, [play, streamUrl]);

  useEffect(() => {
    const subscriptions = [
      TrackPlayer.addEventListener(Event.PlaybackError, scheduleReconnect),
      TrackPlayer.addEventListener(Event.PlaybackQueueEnded, scheduleReconnect),
      TrackPlayer.addEventListener(Event.PlaybackState, ({ state: nextState }) => {
        if (nextState !== State.Playing || !intendsToPlay.current) return;
        clearTimers();
        setIsConnecting(false);
        setError(null);
        setReconnectAttempt(0);
        stableTimer.current = setTimeout(() => {
          retries.current = 0;
          stableTimer.current = null;
        }, 8000);
      }),
      TrackPlayer.addEventListener(Event.RemotePause, cancelPlayback),
      TrackPlayer.addEventListener(Event.RemoteStop, cancelPlayback),
      TrackPlayer.addEventListener(Event.RemotePlay, () => {
        if (!streamRef.current || intendsToPlay.current) return;
        intendsToPlay.current = true;
        retries.current = 0;
        setError(null);
      }),
    ];

    return () => {
      commandId.current += 1;
      clearTimers();
      subscriptions.forEach((subscription) => subscription.remove());
    };
  }, [cancelPlayback, clearTimers, scheduleReconnect]);

  return { isPlaying, isBuffering, error, reconnectAttempt, play, pause, toggle };
}

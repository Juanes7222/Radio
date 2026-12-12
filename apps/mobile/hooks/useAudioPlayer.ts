import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import TrackPlayer, { Event, State } from 'react-native-track-player';
import { initTrackPlayer } from '../service';
import { startPerfAttempt, type PerfOutcome, type PlaybackTrigger } from '@/lib/perf';

const RECONNECT_DELAYS = [3000, 5000, 10000, 20000, 30000];
const CONNECTION_TIMEOUT_MS = 12_000;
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
  const connectionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const interrupted = useRef(false);
  const playbackTiming = useRef<ReturnType<typeof startPerfAttempt> | null>(null);
  const timedCommand = useRef<number | null>(null);

  const [isConnecting, setIsConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reconnectAttempt, setReconnectAttempt] = useState(0);
  const [restored, setRestored] = useState(false);
  const isPlaying = state === State.Playing;
  const isBuffering = isConnecting || state === State.Loading || state === State.Buffering;

  const finishPlaybackTiming = useCallback((outcome: PerfOutcome) => {
    playbackTiming.current?.(outcome);
    playbackTiming.current = null;
    timedCommand.current = null;
  }, []);

  const clearTimers = useCallback(() => {
    if (retryTimer.current) clearTimeout(retryTimer.current);
    if (stableTimer.current) clearTimeout(stableTimer.current);
    if (connectionTimer.current) clearTimeout(connectionTimer.current);
    retryTimer.current = null;
    stableTimer.current = null;
    connectionTimer.current = null;
  }, []);

  const startStream = useCallback((): Promise<void> => {
    const id = ++commandId.current;
    const url = streamRef.current;
    const run = queue.current.then(async () => {
      if (id !== commandId.current || !intendsToPlay.current || !url) return;
      await initTrackPlayer();
      if (id !== commandId.current) return;
      // Android's reset waits 300 ms before clearing the queue.
      await TrackPlayer.stop();
      if (id !== commandId.current) return;
      const metadata = metadataRef.current;
      await TrackPlayer.setQueue([{
        url,
        title: metadata.title || 'La Voz de la Verdad',
        artist: metadata.artist || 'En vivo',
        artwork: metadata.artwork || undefined,
        isLiveStream: true,
      }]);
      if (id !== commandId.current) return;
      timedCommand.current = id;
      await TrackPlayer.play();
    }).catch((cause: unknown) => {
      if (id === commandId.current) throw cause;
    });
    queue.current = run.catch(() => {});
    return run;
  }, []);

  const scheduleReconnect = useCallback(function scheduleRetry() {
    if (!intendsToPlay.current || retryTimer.current) return;
    playbackTiming.current ??= startPerfAttempt('playback', 'reconnect');
    clearTimers();
    interrupted.current = true;
    setRestored(false);
    commandId.current += 1;

    const delay = RECONNECT_DELAYS[retries.current];
    if (delay === undefined || !streamRef.current) {
      finishPlaybackTiming('failed');
      intendsToPlay.current = false;
      setReconnectAttempt(0);
      setIsConnecting(false);
      setError(CONNECTION_ERROR);
      const stop = queue.current.then(() => TrackPlayer.stop()).catch(() => {});
      queue.current = stop;
      return;
    }

    retries.current += 1;
    setReconnectAttempt(retries.current);
    setIsConnecting(true);
    retryTimer.current = setTimeout(() => {
      retryTimer.current = null;
      connectionTimer.current = setTimeout(scheduleRetry, CONNECTION_TIMEOUT_MS);
      void startStream().catch(scheduleRetry);
    }, delay);
  }, [clearTimers, finishPlaybackTiming, startStream]);

  const play = useCallback(async (trigger: PlaybackTrigger = 'play') => {
    if (!streamRef.current) return;
    finishPlaybackTiming('cancelled');
    playbackTiming.current = startPerfAttempt('playback', trigger);
    clearTimers();
    intendsToPlay.current = true;
    retries.current = 0;
    setError(null);
    setReconnectAttempt(0);
    setIsConnecting(true);
    connectionTimer.current = setTimeout(scheduleReconnect, CONNECTION_TIMEOUT_MS);
    await startStream().catch(scheduleReconnect);
  }, [clearTimers, finishPlaybackTiming, scheduleReconnect, startStream]);

  const cancelPlayback = useCallback(() => {
    finishPlaybackTiming('cancelled');
    commandId.current += 1;
    intendsToPlay.current = false;
    retries.current = 0;
    interrupted.current = false;
    clearTimers();
    setIsConnecting(false);
    setError(null);
    setReconnectAttempt(0);
    setRestored(false);
  }, [clearTimers, finishPlaybackTiming]);

  const pause = useCallback(async (resetQueue = false) => {
    cancelPlayback();
    const run = queue.current.then(() => resetQueue ? TrackPlayer.reset() : TrackPlayer.stop()).catch(() => {});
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
    if (previousUrl !== streamUrl && streamUrl && intendsToPlay.current) void play('quality_change');
  }, [play, streamUrl]);

  useEffect(() => {
    const subscriptions = [
      TrackPlayer.addEventListener(Event.PlaybackError, scheduleReconnect),
      TrackPlayer.addEventListener(Event.PlaybackQueueEnded, scheduleReconnect),
      TrackPlayer.addEventListener(Event.PlaybackState, ({ state: nextState }) => {
        if (nextState === State.Buffering && intendsToPlay.current && !connectionTimer.current && !retryTimer.current) {
          connectionTimer.current = setTimeout(scheduleReconnect, CONNECTION_TIMEOUT_MS);
        }
        if (nextState !== State.Playing || !intendsToPlay.current) return;
        if (timedCommand.current === commandId.current) {
          finishPlaybackTiming(retries.current > 0 ? 'recovered' : 'ready');
        }
        clearTimers();
        if (interrupted.current) setRestored(true);
        interrupted.current = false;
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
        playbackTiming.current = startPerfAttempt('playback', 'remote');
        timedCommand.current = commandId.current;
        intendsToPlay.current = true;
        retries.current = 0;
        setError(null);
      }),
    ];

    return () => {
      finishPlaybackTiming('cancelled');
      commandId.current += 1;
      clearTimers();
      subscriptions.forEach((subscription) => subscription.remove());
    };
  }, [cancelPlayback, clearTimers, finishPlaybackTiming, scheduleReconnect]);

  useEffect(() => {
    if (!restored) return;
    const timer = setTimeout(() => setRestored(false), 4500);
    return () => clearTimeout(timer);
  }, [restored]);

  return useMemo(() => (
    { isPlaying, isBuffering, error, reconnectAttempt, restored, play, pause, toggle }
  ), [isPlaying, isBuffering, error, reconnectAttempt, restored, play, pause, toggle]);
}

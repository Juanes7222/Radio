import { useState, useRef, useCallback, useEffect } from 'react';
import type { StreamQuality, PlayerState } from '@radio/types';
import { readVolume, writeVolume } from '@/lib/playerStorage';

const RECONNECT_DELAYS = [3000, 5000, 10000, 20000, 30000];
const CONNECTION_TIMEOUT_MS = 12_000;
const STABLE_PLAYBACK_MS = 8000;
const AUDIO_ERROR = 'La señal de audio no está disponible';

export function useAudioPlayer({ streamUrl }: { streamUrl: string }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const [hasAnalyser, setHasAnalyser] = useState(false);
  const [initialVolume] = useState(readVolume);
  const streamUrlRef = useRef(streamUrl);
  const wantsPlayback = useRef(false);
  const command = useRef(0);
  const retryCount = useRef(0);
  const playingSince = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const signals = useRef<{ start: () => void } | null>(null);
  const [reconnectAttempt, setReconnectAttempt] = useState(0);
  const [restored, setRestored] = useState(false);
  const interrupted = useRef(false);
  const [state, setState] = useState<PlayerState>({
    isPlaying: false, isMuted: false, requiresUserGesture: false, volume: initialVolume,
    quality: '128', isLive: false, isLoading: false, error: null,
  });

  useEffect(() => {
    streamUrlRef.current = streamUrl;
  }, [streamUrl]);

  useEffect(() => {
    if (!restored) return;
    const timeout = setTimeout(() => setRestored(false), 4500);
    return () => clearTimeout(timeout);
  }, [restored]);

  const clearTimer = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
  }, []);

  useEffect(() => {
    const audio = new Audio();
    audio.crossOrigin = 'anonymous';
    audio.preload = 'none';
    audio.volume = initialVolume / 100;
    audioRef.current = audio;

    const fail = (requiresUserGesture = false) => {
      clearTimer();
      wantsPlayback.current = false;
      command.current++;
      playingSince.current = 0;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      setReconnectAttempt(0);
      setState((prev) => ({
        ...prev,
        isPlaying: false,
        isLoading: false,
        requiresUserGesture,
        error: requiresUserGesture ? null : AUDIO_ERROR,
      }));
    };

    const start = () => {
      clearTimer();
      const url = streamUrlRef.current;
      if (!url) {
        fail();
        return;
      }
      const id = ++command.current;
      audio.src = url;
      timer.current = setTimeout(() => {
        timer.current = undefined;
        scheduleRetry();
      }, CONNECTION_TIMEOUT_MS);

      void audio.play().catch((error: unknown) => {
        if (id !== command.current || !wantsPlayback.current) return;
        if (error instanceof DOMException && error.name === 'NotAllowedError') {
          fail(true);
          return;
        }
        handleError();
      });
    };

    const scheduleRetry = () => {
      if (!wantsPlayback.current || timer.current !== undefined) return;
      if (playingSince.current && Date.now() - playingSince.current >= STABLE_PLAYBACK_MS) retryCount.current = 0;
      playingSince.current = 0;
      interrupted.current = true;
      setRestored(false);
      const delay = RECONNECT_DELAYS[retryCount.current];
      if (delay === undefined) {
        fail();
        return;
      }
      command.current++;
      setReconnectAttempt(++retryCount.current);
      setState((prev) => ({ ...prev, isPlaying: false, isLoading: true }));
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      timer.current = setTimeout(start, delay);
    };

    const handleError = () => {
      if (!wantsPlayback.current || !audio.hasAttribute('src')) return;
      clearTimer();
      scheduleRetry();
    };
    const handlePlaying = () => {
      if (!wantsPlayback.current) return;
      clearTimer();
      playingSince.current ||= Date.now();
      setReconnectAttempt(0);
      if (interrupted.current) setRestored(true);
      interrupted.current = false;
      setState((prev) => ({ ...prev, isPlaying: true, isLoading: false, error: null, requiresUserGesture: false }));
    };
    const handleWaiting = () => {
      if (!wantsPlayback.current || timer.current !== undefined) return;
      setState((prev) => ({ ...prev, isLoading: true }));
      timer.current = setTimeout(() => {
        timer.current = undefined;
        scheduleRetry();
      }, CONNECTION_TIMEOUT_MS);
    };
    const handleVolumeChange = () => {
      const volume = Math.round(audio.volume * 100);
      setState((prev) => ({ ...prev, volume, isMuted: audio.muted }));
      writeVolume(volume);
    };

    signals.current = { start };
    audio.addEventListener('playing', handlePlaying);
    audio.addEventListener('waiting', handleWaiting);
    audio.addEventListener('error', handleError);
    audio.addEventListener('ended', handleError);
    audio.addEventListener('volumechange', handleVolumeChange);
    const playbackCommand = command;
    return () => {
      wantsPlayback.current = false;
      playbackCommand.current++;
      interrupted.current = false;
      clearTimer();
      signals.current = null;
      audio.removeEventListener('playing', handlePlaying);
      audio.removeEventListener('waiting', handleWaiting);
      audio.removeEventListener('error', handleError);
      audio.removeEventListener('ended', handleError);
      audio.removeEventListener('volumechange', handleVolumeChange);
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      audioRef.current = null;
      if (audioContextRef.current) void audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
      analyserRef.current = null;
      setHasAnalyser(false);
      setRestored(false);
      setReconnectAttempt(0);
      setState((prev) => prev.isPlaying || prev.isLoading || prev.error
        ? { ...prev, isPlaying: false, isLoading: false, error: null } : prev);
    };
  }, [clearTimer, initialVolume]);

  const initAudioGraph = useCallback(() => {
    if (audioContextRef.current || !audioRef.current) return;
    try {
      const AudioContextCtor = window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const context = new AudioContextCtor();
      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      context.createMediaElementSource(audioRef.current).connect(analyser);
      analyser.connect(context.destination);
      audioContextRef.current = context;
      analyserRef.current = analyser;
      setHasAnalyser(true);
    } catch {
      // Native media playback still works without the analyser.
    }
  }, []);

  const play = useCallback(() => {
    if (!signals.current || wantsPlayback.current || !streamUrlRef.current) return;
    initAudioGraph();
    if (audioContextRef.current?.state === 'suspended') void audioContextRef.current.resume().catch(() => {});
    wantsPlayback.current = true;
    retryCount.current = 0;
    setReconnectAttempt(0);
    setState((prev) => ({ ...prev, isLoading: true, error: null, requiresUserGesture: false }));
    signals.current.start();
  }, [initAudioGraph]);

  const pause = useCallback(() => {
    wantsPlayback.current = false;
    command.current++;
    playingSince.current = 0;
    interrupted.current = false;
    clearTimer();
    const audio = audioRef.current;
    audio?.pause();
    audio?.removeAttribute('src');
    audio?.load();
    setRestored(false);
    setReconnectAttempt(0);
    setState((prev) => ({ ...prev, isPlaying: false, isLoading: false, error: null }));
  }, [clearTimer]);

  const togglePlay = useCallback(() => {
    if (wantsPlayback.current) pause();
    else play();
  }, [play, pause]);

  const setVolume = useCallback((volume: number) => {
    if (audioRef.current) audioRef.current.volume = Math.max(0, Math.min(100, volume)) / 100;
  }, []);
  const toggleMute = useCallback(() => {
    if (audioRef.current) audioRef.current.muted = !audioRef.current.muted;
  }, []);
  const setQuality = useCallback((quality: StreamQuality) => {
    setState((prev) => ({ ...prev, quality }));
  }, []);

  return { audioRef, analyserRef, hasAnalyser, state, reconnectAttempt, restored, play, pause, togglePlay, setVolume, toggleMute, setQuality };
}

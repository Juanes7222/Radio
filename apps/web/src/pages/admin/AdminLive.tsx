import { useEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import { ConfirmDialog } from '@/components/ui-custom/ConfirmDialog';
import { Mic, MicOff, Radio, AlertTriangle, Clock } from 'lucide-react';
import axios from 'axios';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { useAdminApi } from '@/hooks/useAdminApi';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import { Faceplate, FaceplateReading } from '@/components/admin/Faceplate';
import { API_BASE_URL } from '@/config';
import type { DjAssignment, LiveRelayStatus } from '@radio/types';

const DOW_LABELS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const STATUS_POLL_MS = 15_000;
const MAX_RECONNECTS = 3;

type Phase = 'testing' | 'idle' | 'connecting' | 'live' | 'error';

function liveRelayUrl(): string {
  const override = import.meta.env.VITE_LIVE_RELAY_URL as string | undefined;
  if (override) return override.replace(/\/+$/, '');
  if (!API_BASE_URL) {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/live-relay`;
  }
  return `${API_BASE_URL.replace(/^http/, 'ws')}/live-relay`;
}

function pickMimeType(): string {
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
  for (const mime of candidates) {
    try {
      if (window.MediaRecorder?.isTypeSupported(mime)) return mime;
    } catch {
      // Sigue con el siguiente candidato.
    }
  }
  return '';
}

function formatElapsed(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function formatSlots(rows: DjAssignment | undefined): string {
  if (!rows || rows.slots.length === 0) return 'Sin franjas';
  return rows.slots
    .map((s) => `${DOW_LABELS[s.dow - 1]} ${s.start}–${s.end}`)
    .join(' · ');
}

interface LiveProps {
  visible: boolean;
  monitor: HTMLElement | null;
  onActiveChange: (active: boolean) => void;
}

export default function AdminLive({ visible, monitor, onActiveChange }: LiveProps) {
  const [confirmStop, setConfirmStop] = useState(false);
  const attempt = useRef(0);
  // Destructure stable callbacks: the hook returns a new object identity on
  // every render, so depending on the whole object would refire effects
  // endlessly and flood the backend (429).
  const { getMyLive, getRelayStatus } = useAdminApi();
  const { user, token, hasPermission } = useAdminAuth();
  const canTransmit = hasPermission('live');
  const canOverride =
    user?.role === 'SUPERADMIN' || user?.role === 'ADMIN';

  const [assignments, setAssignments] = useState<DjAssignment[]>([]);
  const [assignmentFailed, setAssignmentFailed] = useState(false);
  const [relayFailed, setRelayFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [relay, setRelay] = useState<LiveRelayStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string>('');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState<string>('');
  const [override, setOverride] = useState(false);
  /**
   * The WebSocket handlers are registered once per connection, so they close
   * over the `phase` of the render that opened it — which is still
   * 'connecting'. Reading `phase` there made both the reconnect and the
   * error branch of `onclose` unreachable, and an unexpected disconnect while
   * live killed the stream silently. The ref carries the live phase instead,
   * and is written together with the state so a handler that runs in the same
   * tick already sees the new value.
   */
  const [phase, setPhaseState] = useState<Phase>('idle');
  const phaseRef = useRef<Phase>('idle');
  const setPhase = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhaseState(next);
  }, []);
  const [error, setError] = useState<string | null>(null);
  const [level, setLevel] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number>(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const reconnectsRef = useRef(0);
  const intentionalStopRef = useRef(false);
  const liveSinceRef = useRef<number>(0);
  /**
   * The retry runs from a timer that outlives the render that opened the
   * socket, so it must reach the current `connectAndGoLive` rather than the
   * one captured back then, which also carried the previous `token`.
   */
  const connectRef = useRef<((streamerUsername: string, useOverride: boolean) => void) | null>(null);

  const refreshStatus = useCallback(() => {
    getRelayStatus()
      .then((res) => {
        setRelay(res.relay);
        setRelayFailed(false);
      })
      .catch(() => setRelayFailed(true));
  }, [getRelayStatus]);

  // The relay has to be polled from the moment the page opens, and `loading`
  // has to be raised before the request or the panel renders an empty cabin.
  useEffect(() => {
    if (!canTransmit) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    getMyLive()
      .then((res) => {
        setAssignmentFailed(false);
        setAssignments(res.rows);
        const firstInSlot = res.rows.find((r) => r.inSlot) ?? res.rows[0];
        if (firstInSlot) setSelected(firstInSlot.streamerUsername);
      })
      .catch(() => setAssignmentFailed(true))
      .finally(() => setLoading(false));
    refreshStatus();
    const poll = setInterval(refreshStatus, STATUS_POLL_MS);
    return () => clearInterval(poll);
  }, [getMyLive, canTransmit, refreshStatus, retry]);

  useEffect(() => {
    if (!canTransmit) return;
    navigator.mediaDevices
      ?.enumerateDevices()
      .then((all) => {
        const mics = all.filter((d) => d.kind === 'audioinput' && d.deviceId);
        setDevices(mics);
        if (mics[0] && !deviceId) setDeviceId(mics[0].deviceId);
      })
      .catch(() => undefined);
    // Solo al montar: la lista de micrófonos no cambia el resto del flujo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canTransmit]);

  const stopMeter = () => {
    cancelAnimationFrame(rafRef.current);
    setLevel(null);
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
  };

  const startMeter = (stream: MediaStream) => {
    try {
      const Ctx = window.AudioContext;
      if (!Ctx) return false;
      const ctx = new Ctx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      analyserRef.current = analyser;
      const data = new Float32Array(analyser.fftSize);
      let lastSample = 0;
      let peak = 0;
      const tick = (time: number) => {
        analyser.getFloatTimeDomainData(data);
        for (const sample of data) peak = Math.max(peak, Math.abs(sample));
        if (time - lastSample >= 100) {
          setLevel(Math.min(0, Math.max(-60, Math.round(20 * Math.log10(peak)))));
          lastSample = time;
          peak = 0;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
      return true;
    } catch {
      return false;
    }
  };

  const cleanup = useCallback(() => {
    attempt.current++;
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    stopMeter();
    try {
      recorderRef.current?.stop();
    } catch {
      // Ya detenido.
    }
    recorderRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (wsRef.current) {
      try {
        wsRef.current.onopen = null;
        wsRef.current.onclose = null;
        wsRef.current.onmessage = null;
        wsRef.current.onerror = null;
        wsRef.current.close();
      } catch {
        // Ya cerrado.
      }
      wsRef.current = null;
    }
  }, []);

  useEffect(() => cleanup, [cleanup]);

  const active = phase === 'live' || phase === 'connecting';
  useEffect(() => {
    onActiveChange(active);
    if (!visible && phase === 'error' && error) toast.error(error);
  }, [active, onActiveChange, phase, error, visible]);

  const connectAndGoLive = useCallback(
    (streamerUsername: string, useOverride: boolean) => {
      if (!token) {
        cleanup();
        setError('Sesión inválida, vuelve a iniciar sesión.');
        setPhase('error');
        return;
      }
      setPhase('connecting');
      setError(null);
      const ws = new WebSocket(liveRelayUrl());
      wsRef.current = ws;
      ws.binaryType = 'arraybuffer';

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'auth', token }));
      };

      ws.onmessage = (event) => {
        let msg: { type?: string; message?: string; relay?: LiveRelayStatus };
        try {
          msg = JSON.parse(String(event.data)) as typeof msg;
        } catch {
          return;
        }
        if (msg.type === 'authed') {
          ws.send(JSON.stringify({ type: 'start', streamerUsername, override: useOverride }));
        } else if (msg.type === 'live') {
          reconnectsRef.current = 0;
          liveSinceRef.current = Date.now();
          setRelay(msg.relay ?? null);
          setPhase('live');
          if (timerRef.current) clearInterval(timerRef.current);
          setElapsed(0);
          timerRef.current = setInterval(() => {
            setElapsed(Math.floor((Date.now() - liveSinceRef.current) / 1000));
          }, 1000);
          const recorder = recorderRef.current;
          if (recorder && recorder.state === 'inactive') {
            try {
              recorder.start(1000);
            } catch {
              setError('No se pudo iniciar la captura de audio.');
              setPhase('error');
              cleanup();
            }
          }
        } else if (msg.type === 'stopped') {
          setRelay(msg.relay ?? null);
          setPhase('idle');
          cleanup();
          refreshStatus();
        } else if (msg.type === 'error') {
          setError(msg.message ?? 'Error en la transmisión.');
          setPhase('error');
          cleanup();
          refreshStatus();
        }
      };

      ws.onclose = () => {
        if (intentionalStopRef.current) {
          intentionalStopRef.current = false;
          return;
        }
        // Corte inesperado en vivo: reintenta dentro de la ventana de gracia
        // del servidor para no cortar la señal al aire.
        const reconnecting = phaseRef.current === 'live' || reconnectsRef.current > 0;
        if (reconnecting && reconnectsRef.current < MAX_RECONNECTS) {
          setPhase('connecting');
          reconnectsRef.current += 1;
          setTimeout(() => {
            if (wsRef.current === ws) connectRef.current?.(streamerUsername, useOverride);
          }, 2000);
        } else {
          setError('Se perdió la conexión con el servidor.');
          setPhase('error');
          cleanup();
          refreshStatus();
        }
      };
    },
    [token, cleanup, refreshStatus, setPhase]
  );

  useEffect(() => {
    connectRef.current = connectAndGoLive;
  }, [connectAndGoLive]);

  const testing = phase === 'testing';
  const stopTest = () => {
    cleanup();
    setPhase('idle');
  };

  const handleStart = async (testOnly = false) => {
    if (!selected) {
      toast.error('Selecciona un DJ.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Este navegador no permite capturar micrófono.');
      setPhase('error');
      return;
    }
    if (phaseRef.current !== 'idle' && phaseRef.current !== 'error') return;
    const currentAttempt = ++attempt.current;
    setPhase(testOnly ? 'testing' : 'connecting');
    setError(null);
    intentionalStopRef.current = false;
    reconnectsRef.current = 0;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: deviceId ? { exact: deviceId } : undefined,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (attempt.current !== currentAttempt) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      streamRef.current = stream;
      const metering = startMeter(stream);
      if (testOnly) {
        if (!metering) {
          cleanup();
          setError('Este navegador no puede medir el nivel de audio.');
          setPhase('error');
          return;
        }
        stream.getAudioTracks()[0]?.addEventListener('ended', () => {
          if (attempt.current === currentAttempt) stopTest();
        }, { once: true });
        void navigator.mediaDevices.enumerateDevices().then(all => {
          if (attempt.current === currentAttempt) setDevices(all.filter(d => d.kind === 'audioinput' && d.deviceId));
        }).catch(() => undefined);
        return;
      }
      const mimeType = pickMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        const socket = wsRef.current;
        if (event.data.size > 0 && socket?.readyState === WebSocket.OPEN) {
          event.data.arrayBuffer().then(
            (buf) => {
              if (socket === wsRef.current && socket.readyState === WebSocket.OPEN) socket.send(buf);
            },
            () => undefined
          );
        }
      };
      connectAndGoLive(selected, override);
    } catch {
      if (attempt.current !== currentAttempt) return;
      cleanup();
      setError('No se pudo iniciar el micrófono. Revisa el dispositivo y sus permisos.');
      setPhase('error');
    }
  };

  const handleStop = () => {
    setConfirmStop(false);
    intentionalStopRef.current = true;
    try {
      wsRef.current?.send(JSON.stringify({ type: 'stop' }));
    } catch {
      // El servidor detectará el cierre y detendrá el relevo.
    }
    setPhase('idle');
    setElapsed(0);
    cleanup();
    refreshStatus();
    toast.success('Transmisión detenida.');
  };

  const liveMonitor = active && monitor && createPortal(
    <Link to="/admin/live" aria-label="Volver al control del micrófono"
      className="flex min-h-9 shrink-0 items-center gap-2 rounded-md border border-tally/50 px-2 text-sm font-medium">
      <Mic className="size-4 text-tally" />
      <span className="hidden xl:inline">Micrófono</span>
      <span className="font-mono tabular-nums">{phase === 'live' ? formatElapsed(elapsed) : 'Conectando'}</span>
    </Link>, monitor);
  if (!visible) return liveMonitor;

  if (!canTransmit) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <MicOff className="mx-auto h-8 w-8 text-faint" />
        <h1 className="mt-4 text-lg font-semibold">Sin permiso de transmisión</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Pide al superadmin el permiso Transmitir en vivo o una asignación de DJ.
        </p>
      </div>
    );
  }

  const current = assignments.find((a) => a.streamerUsername === selected);
  const otherLive = relay?.active && phase !== 'live';
  const errMsg = axios.isAxiosError(error) ? 'Error de conexión.' : error;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {liveMonitor}
      <ConfirmDialog open={confirmStop} onOpenChange={setConfirmStop}
        title={phase === 'connecting' ? '¿Cancelar la conexión?' : '¿Detener la transmisión?'}
        description="Se cerrará la conexión del micrófono con la estación."
        confirmLabel={phase === 'connecting' ? 'Cancelar conexión' : 'Detener transmisión'} onConfirm={handleStop} />
      <div>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Transmitir en vivo</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Prueba el nivel de entrada antes de emitir. Usa audífonos para evitar el acople.
        </p>
      </div>

      {/* The panel's faceplate: whether anyone is on air, before the cabina's
          controls. The tally phase lights the lamp the same way the ON AIR
          strip does; a relay held by someone else reads as held. */}
      <Faceplate
        lamp={
          phase === 'live'
            ? 'bg-tally animate-tally'
            : phase === 'connecting'
              ? 'bg-warning'
              : relay?.active
                ? 'bg-tally/60'
                : 'bg-faint/40'
        }
        label="Estado de la cabina"
        verdict={
          <span
            className={
              phase === 'live'
                ? 'text-tally'
                : phase === 'connecting'
                  ? 'text-warning'
                  : relay?.active
                    ? 'text-tally'
                    : 'text-muted-foreground'
            }
          >
            {phase === 'live'
              ? `Estás al aire · ${formatElapsed(elapsed)}`
              : phase === 'connecting'
                ? 'Conectando al relevo...'
                : relayFailed ? 'Sin conexión con el relevo'
                : relay?.active
                  ? `${relay.streamerUsername} está al aire`
                  : testing ? 'Prueba local · sin emitir' : 'Tu micrófono está apagado'}
          </span>
        }
        slots={[
          <FaceplateReading
            key="slot"
            label={current?.inSlot ? 'En franja' : 'Horario'}
          >
            {current?.inSlot && current.slotEndsAt
              ? `Hasta ${current.slotEndsAt}`
              : current?.inSlot ? "Disponible" : formatSlots(current)}
          </FaceplateReading>,
        ]}
      />

      <Card className={phase === 'live' ? 'border-tally/50' : undefined}>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Radio className={`h-5 w-5 ${phase === 'live' ? 'text-tally' : 'text-primary'}`} />
            Entrada de audio
          </CardTitle>
          {/* The state lives on the faceplate above; the header badge would say
              it a second time. */}
        </CardHeader>
        <CardContent className="space-y-4">
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : assignmentFailed && !active ? (
            <div className="space-y-3 text-center">
              <p role="alert" className="text-sm text-warning">No se pudieron consultar tus DJs. Comprueba la conexión.</p>
              <Button variant="outline" onClick={() => setRetry(value => value + 1)}>Reintentar</Button>
            </div>
          ) : assignments.length === 0 && !active ? (
            <div className="py-6 text-center">
              <Mic className="mx-auto h-8 w-8 text-faint" />
              <p className="mt-3 text-sm font-medium">No tienes DJs asignados</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Pide al superadmin que te asigne un DJ con su franja horaria.
              </p>
            </div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>DJ</Label>
                  <Select value={selected} onValueChange={setSelected} disabled={phase !== 'idle' && phase !== 'error'}>
                    <SelectTrigger className="w-full" aria-label="DJ asignado">
                      <SelectValue placeholder="Selecciona tu DJ" />
                    </SelectTrigger>
                    <SelectContent>
                      {assignments.map((a) => (
                        <SelectItem key={a.id} value={a.streamerUsername}>
                          {a.streamerUsername}
                          {a.inSlot ? ' · en franja' : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Micrófono</Label>
                  <Select value={deviceId} onValueChange={value => { if (testing) stopTest(); setDeviceId(value); }} disabled={phase === 'live' || phase === 'connecting'}>
                    <SelectTrigger className="w-full" aria-label="Micrófono">
                      <SelectValue placeholder="Micrófono por defecto" />
                    </SelectTrigger>
                    <SelectContent>
                      {devices.map((d) => (
                        <SelectItem key={d.deviceId} value={d.deviceId}>
                          {d.label || `Micrófono ${d.deviceId.slice(0, 6)}`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {current?.inSlot && current.slots.length > 0 && (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Clock className="size-4 shrink-0" />{formatSlots(current)}
                </p>
              )}

              {!active && (
                <div className="flex flex-wrap items-center gap-3">
                  <Button variant="outline" onClick={() => testing ? stopTest() : void handleStart(true)}>
                    {testing ? <MicOff /> : <Mic />}{testing ? 'Detener prueba' : 'Probar micrófono'}
                  </Button>
                  <p className="text-sm text-muted-foreground">{testing ? 'Detén la prueba antes de salir al aire.' : 'Prueba local sin grabar ni emitir.'}</p>
                </div>
              )}
              {(testing || active) && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium">{testing ? 'Prueba local · Sin emitir' : phase === 'live' ? 'En vivo' : 'Conectando…'}</span>
                    <span className="font-mono tabular-nums">{level === null ? 'Sin medición' : level <= -60 ? '≤ −60 dBFS' : `${level} dBFS`}</span>
                  </div>
                  {level !== null && <>
                    <div className="h-3 overflow-hidden rounded bg-muted" role="meter" aria-label="Pico del micrófono"
                      aria-valuenow={level} aria-valuemin={-60} aria-valuemax={0} aria-valuetext={`${level} dBFS`}>
                      <div className={`h-full origin-left ${level >= -1 ? 'bg-tally' : level >= -6 ? 'bg-warning' : 'bg-success'}`}
                        style={{ transform: `scaleX(${(level + 60) / 60})` }} />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {level >= -1 ? 'Pico cerca del límite. Reduce la ganancia.' : level <= -60 ? 'Sin señal apreciable. Comprueba el micrófono.' : 'Nivel de entrada · Evita que los picos lleguen a 0 dBFS.'}
                    </p>
                  </>}
                </div>
              )}

              {canOverride && !active && (
                <details open={override || undefined}>
                  <summary className="cursor-pointer py-2 text-sm font-medium">Opciones de administrador{override && ' · Fuera de franja habilitado'}</summary>
                  <label className="flex cursor-pointer items-start gap-2 text-sm text-muted-foreground">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={override}
                      onChange={(e) => setOverride(e.target.checked)}
                    />
                    Transmitir fuera de franja (permiso de admin, queda en bitácora)
                  </label>
                </details>
              )}

              {errMsg && (
                <div className="flex items-start gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errMsg}</span>
                </div>
              )}

              {relayFailed && !active && (
                <Button variant="outline" onClick={refreshStatus}>Comprobar el relevo</Button>
              )}
              {otherLive && !relayFailed && (
                <div className="flex items-start gap-2 rounded-lg bg-warning/10 p-3 text-sm text-warning">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    {relay?.streamerUsername} está en vivo
                    {relay?.adminEmail ? ` (${relay.adminEmail})` : ''}. Solo una
                    transmisión a la vez.
                  </span>
                </div>
              )}

              {active ? (
                <Button variant="destructive" size="lg" className="w-full" onClick={() => setConfirmStop(true)}>
                  <MicOff className="h-5 w-5" />
                  {phase === 'connecting' ? 'Cancelar conexión' : 'Salir del aire'}
                </Button>
              ) : (
                <Button
                  size="lg"
                  className="w-full"
                  onClick={() => void handleStart()}
                  disabled={testing || (!current?.inSlot && !override)}
                >
                  <Mic className="h-5 w-5" />
                  Salir al aire
                </Button>
              )}
              {current && !current.inSlot && !override && (
                <p className="text-center text-xs text-faint">
                  El botón se habilita dentro de tu franja asignada.
                </p>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

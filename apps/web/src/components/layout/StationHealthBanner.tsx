import { useEffect, useState } from 'react';
import { SERVICE_MESSAGES, type HealthStatus, type PublicHealthSnapshot } from '@radio/types';
import { API_BASE_URL } from '@/config';
import { useGlobalAudio } from '@/hooks/useGlobalAudio';
import { useOffline } from '@/hooks/useOffline';
import { ServiceNotice } from './ServiceNotice';
import { StreamDownHelp } from './StreamDownHelp';

const POLL_MS = 60_000;

export function StationHealthBanner() {
  const offline = useOffline();
  const { playerState, reconnectAttempt, restored, play, pause } = useGlobalAudio();
  const [status, setStatus] = useState<HealthStatus>('ok');

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;

    const syncVisibility = () => {
      clearTimeout(timer);
      controller?.abort();
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;

      const request = new AbortController();
      controller = request;
      const deadline = setTimeout(() => request.abort(), 4000);
      void fetch(`${API_BASE_URL}/api/health/public`, { signal: request.signal, cache: 'no-store' })
        .then(async (res): Promise<PublicHealthSnapshot | null> => res.ok ? res.json() : null)
        .then((data) => {
          if (controller !== request || request.signal.aborted) return;
          setStatus(data?.checkedAt && (data.status === 'degraded' || data.status === 'critical') ? data.status : 'ok');
        })
        .catch(() => {
          if (controller === request && document.visibilityState === 'visible') setStatus('ok');
        })
        .finally(() => {
          clearTimeout(deadline);
          if (controller === request && document.visibilityState === 'visible' && navigator.onLine) {
            timer = setTimeout(syncVisibility, POLL_MS);
          }
        });
    };

    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility);
    window.addEventListener('online', syncVisibility);
    window.addEventListener('offline', syncVisibility);
    return () => {
      const request = controller;
      controller = undefined;
      request?.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', syncVisibility);
      window.removeEventListener('online', syncVisibility);
      window.removeEventListener('offline', syncVisibility);
    };
  }, []);

  if (offline) return null;
  if (reconnectAttempt > 0) {
    return <ServiceNotice state="checking" message="Reconectando con la señal de audio…" action={{ label: 'Cancelar', run: pause }} />;
  }
  if (playerState.error) {
    return (
      <ServiceNotice state="audio" message={SERVICE_MESSAGES.audio} action={{ label: 'Volver a escuchar', run: play }}>
        <StreamDownHelp />
      </ServiceNotice>
    );
  }
  if (restored) return <ServiceNotice state="restored" message={SERVICE_MESSAGES.restored} />;
  const warning = !playerState.isPlaying && status !== 'ok';
  return (
    <ServiceNotice state={warning ? 'audio' : undefined}
      message={warning ? 'Estamos detectando problemas con la transmisión.' : ''}
    >
      {warning && status === 'critical' && <StreamDownHelp />}
    </ServiceNotice>
  );
}

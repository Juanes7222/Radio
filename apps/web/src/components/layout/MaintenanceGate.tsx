import { Activity, type ReactNode, useEffect, useState } from 'react';
import { useServiceAvailability } from '@radio/api';
import { SERVICE_MESSAGES } from '@radio/types';
import { API_BASE_URL } from '@/config';
import { useOffline } from '@/hooks/useOffline';
import MaintenancePage from '@/pages/MaintenancePage';
import { ServiceNotice } from './ServiceNotice';

export function MaintenanceGate({ children }: { children: ReactNode }) {
  const [foreground, setForeground] = useState(() => document.visibilityState === 'visible');
  const offline = useOffline();
  const availability = useServiceAvailability(API_BASE_URL, foreground, offline);

  useEffect(() => {
    const syncVisibility = () => setForeground(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', syncVisibility);
    return () => document.removeEventListener('visibilitychange', syncVisibility);
  }, []);

  if (availability.result === 'pending' && !offline) {
    return <main className="grid min-h-[100dvh] place-items-center bg-background px-4 text-muted-foreground"><p>{SERVICE_MESSAGES.checking}</p></main>;
  }

  const state = offline ? 'offline' : availability.checking ? 'checking'
    : availability.result === 'unknown' ? 'unavailable'
      : availability.announcement ? 'restored' : undefined;
  const message = state && state !== 'restored' ? SERVICE_MESSAGES[state] : availability.announcement;
  return (
    <>
      {availability.maintenance ? (
        <MaintenancePage status={availability.maintenance} offline={offline}
          unverified={availability.result === 'unknown'} checking={availability.checking}
          announcement={availability.announcement} onCheck={availability.checkNow}
        />
      ) : (
        <ServiceNotice state={state} message={message} action={state === 'unavailable'
          ? { label: 'Comprobar estado', run: availability.checkNow } : undefined} />
      )}
      {availability.stationOpened && (
        <Activity mode={availability.maintenance ? 'hidden' : 'visible'}>{children}</Activity>
      )}
    </>
  );
}

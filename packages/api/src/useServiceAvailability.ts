import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchMaintenanceStatus, type MaintenanceCheck } from './maintenance';
import type { MaintenanceStatus, MobileUpdatePolicy } from '@radio/types';

const POLL_MS = 60_000;
const MAX_DELAY_MS = 4 * POLL_MS;

export interface ServiceAvailability {
  mobileUpdates?: MobileUpdatePolicy;
  maintenance: MaintenanceStatus | null;
  stationOpened: boolean;
  result: 'pending' | MaintenanceCheck['state'];
  announcement: string;
}

const initial: ServiceAvailability = { maintenance: null, stationOpened: false, result: 'pending', announcement: '' };

export function applyServiceCheck(
  previous: ServiceAvailability,
  check: MaintenanceCheck,
  manual: boolean,
): ServiceAvailability {
  const maintenance = check.state === 'enabled' ? check.status
    : check.state === 'disabled' ? null : previous.maintenance;
  let announcement = previous.announcement;
  if (check.state === 'disabled' && previous.maintenance) {
    announcement = 'Terminó el mantenimiento.';
  } else if (check.state !== previous.result || manual) {
    announcement = check.state === 'enabled' ? manual ? 'El mantenimiento sigue activo.' : ''
      : check.state === 'unknown' ? 'No pudimos comprobar el estado.'
        : previous.result === 'unknown' ? 'Volvimos a conectar con el servicio.'
          : manual ? 'El servicio respondió.' : '';
  }
  const mobileUpdates = check.state === 'unknown' ? previous.mobileUpdates : check.mobileUpdates;
  return { maintenance, mobileUpdates, stationOpened: previous.stationOpened || maintenance === null, result: check.state, announcement };
}

export function useServiceAvailability(apiBaseUrl: string, active: boolean, offline: boolean) {
  const [availability, setAvailability] = useState(initial);
  const [checking, setChecking] = useState(false);
  const request = useRef<((manual: boolean) => void) | null>(null);
  const checkNow = useCallback(() => request.current?.(true), []);
  const failureCount = useRef(0);

  useEffect(() => {
    if (availability.result !== 'disabled' || !availability.announcement) return;
    const timer = setTimeout(() => {
      setAvailability((previous) => ({ ...previous, announcement: '' }));
    }, 5000);
    return () => clearTimeout(timer);
  }, [availability.announcement, availability.result]);

  useEffect(() => {
    if (offline) {
      setAvailability((previous) => applyServiceCheck(previous, { state: 'unknown' }, false));
    }
    if (!active || offline) return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;
    let disposed = false;
    let manualRequested = false;

    const check = (manual: boolean) => {
      if (manual) {
        manualRequested = true;
        setChecking(true);
        setAvailability((previous) => ({ ...previous, announcement: '' }));
      }
      if (controller) return;

      clearTimeout(timer);
      controller = new AbortController();
      void fetchMaintenanceStatus(apiBaseUrl, 4000, controller.signal).then((result) => {
        if (disposed) return;
        controller = undefined;
        setChecking(false);
        const wasManual = manualRequested;
        manualRequested = false;
        setAvailability((previous) => applyServiceCheck(previous, result, wasManual));
        failureCount.current = result.state === 'unknown' ? Math.min(failureCount.current + 1, 3) : 0;
        const delay = Math.min(POLL_MS * 2 ** Math.max(0, failureCount.current - 1), MAX_DELAY_MS);
        timer = setTimeout(() => check(false), delay);
      });
    };

    request.current = check;
    check(false);
    return () => {
      disposed = true;
      controller?.abort();
      clearTimeout(timer);
      request.current = null;
      setChecking(false);
    };
  }, [active, apiBaseUrl, offline]);

  return { ...availability, checking, checkNow };
}

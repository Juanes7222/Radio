import axios from 'axios';
import type { MaintenanceStatus, MobileUpdatePolicy } from '@radio/types';

const MAINTENANCE_TIMEOUT_MS = 4000;

/**
 * A failed read cannot confirm the start or end of maintenance.
 */
export type MaintenanceCheck =
  | { state: 'disabled'; mobileUpdates?: MobileUpdatePolicy }
  | { state: 'enabled'; status: MaintenanceStatus; mobileUpdates?: MobileUpdatePolicy }
  | { state: 'unknown' };

function isMobileUpdatePolicy(value: unknown): value is MobileUpdatePolicy {
  if (!value || typeof value !== 'object') return false;
  const policy = value as Record<string, unknown>;
  return [policy.androidReleased, policy.androidPrayer, policy.androidFeedback].every(
    code => typeof code === 'number' && Number.isSafeInteger(code) && code >= 0 && code <= 2_100_000_000,
  ) && [policy.iosPrayer, policy.iosFeedback].every(
    version => typeof version === 'string' && (version === '' || /^\d{1,8}(\.\d{1,8}){0,2}$/.test(version)),
  );
}

/** Narrows the public response without trusting the transport. */
export function isMaintenanceStatus(data: unknown): data is MaintenanceStatus {
  if (!data || typeof data !== 'object') return false;

  const candidate = data as Record<string, unknown>;
  return (
    typeof candidate.enabled === 'boolean' &&
    typeof candidate.title === 'string' &&
    typeof candidate.message === 'string' &&
    typeof candidate.footerNote === 'string'
  );
}

/**
 * Reads the current maintenance status once without throwing.
 */
export async function fetchMaintenanceStatus(
  apiBaseUrl: string,
  timeoutMs = MAINTENANCE_TIMEOUT_MS,
  signal?: AbortSignal,
): Promise<MaintenanceCheck> {
  try {
    const response = await axios.get<unknown>(`${apiBaseUrl}/api/maintenance`, {
      timeout: timeoutMs,
      signal,
      headers: { Accept: 'application/json' },
    });

    if (!isMaintenanceStatus(response.data)) return { state: 'unknown' };

    const policy = 'mobileUpdates' in response.data ? response.data.mobileUpdates : undefined;
    const mobileUpdates = isMobileUpdatePolicy(policy) ? policy : undefined;
    return response.data.enabled
      ? { state: 'enabled', status: response.data, mobileUpdates }
      : { state: 'disabled', mobileUpdates };
  } catch {
    return { state: 'unknown' };
  }
}

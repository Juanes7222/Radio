import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { DATA_POLICY_VERSION, isDiagnosticError, type DiagnosticError } from '@radio/types';
import { BACKEND_URL } from '@/constants/api';
import { getExistingInstallation, getInstallation } from '@/lib/device';
import { privacyRequest } from '@/lib/privacyRequest';
import {
  createSessionDeduper,
  shouldReportOpen,
  stationDay,
} from '@/lib/telemetry';

const LAST_OPEN_DAY_KEY = '@radio/telemetryLastOpenDay';
const DIAGNOSTICS_KEY = '@radio/diagnostics';
const REVOCATION_KEY = '@radio/diagnosticsRevocationPending';
const REQUEST_TIMEOUT_MS = 8000;

interface ErrorUtilsLike {
  getGlobalHandler: () => (error: Error, isFatal?: boolean) => void;
  setGlobalHandler: (handler: (error: Error, isFatal?: boolean) => void) => void;
}

// Fast Refresh re-runs the layout module, and wrapping the handler twice would
// report every failure twice: each wrapper owns its own session deduper.
declare global {
  var __telemetryErrorHandlerInstalled: boolean | undefined;
}

function currentAppVersion(): string {
  return Constants.expoConfig?.version ?? '0.0.0';
}

export async function readDiagnosticsEnabled(): Promise<boolean> {
  return (await AsyncStorage.getItem(DIAGNOSTICS_KEY)) === DATA_POLICY_VERSION;
}

let pendingDiagnosticsPreference = Promise.resolve();

export function setDiagnosticsEnabled(enabled: boolean): Promise<void> {
  const saved = pendingDiagnosticsPreference.then(() => saveDiagnosticsPreference(enabled));
  pendingDiagnosticsPreference = saved.catch(() => {});
  return saved;
}

async function saveDiagnosticsPreference(enabled: boolean): Promise<void> {
  if (!enabled) {
    await AsyncStorage.setItem(REVOCATION_KEY, 'true');
    await AsyncStorage.multiRemove([DIAGNOSTICS_KEY, LAST_OPEN_DAY_KEY]);
  }
  const installation = enabled ? await getInstallation() : await getExistingInstallation();
  if (installation) {
    const response = await privacyRequest('/privacy/diagnostics', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'x-installation-token': installation.token },
      body: JSON.stringify({ deviceId: installation.deviceId, enabled, adult: enabled, policyVersion: DATA_POLICY_VERSION }),
    });
    if (!response.ok) throw new Error('Diagnostics preference not saved');
  }
  await AsyncStorage.removeItem(REVOCATION_KEY);
  if (enabled) {
    await AsyncStorage.setItem(DIAGNOSTICS_KEY, DATA_POLICY_VERSION);
    void reportAppOpen();
  }
}

export function clearDiagnosticsPreference(): Promise<void> {
  return AsyncStorage.multiRemove([DIAGNOSTICS_KEY, REVOCATION_KEY, LAST_OPEN_DAY_KEY]);
}

export async function retryDiagnosticsRevocation(): Promise<void> {
  const retry = pendingDiagnosticsPreference.then(async () => {
    if (await AsyncStorage.getItem(REVOCATION_KEY)) await saveDiagnosticsPreference(false);
  });
  pendingDiagnosticsPreference = retry.catch(() => {});
  await retry;
}

async function post(path: string, data: Record<string, unknown>): Promise<boolean> {
  if (!(await readDiagnosticsEnabled())) return false;
  const installation = await getExistingInstallation();
  if (!installation) return false;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${BACKEND_URL}/api/telemetry/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-installation-token': installation.token },
      body: JSON.stringify({
        ...data, deviceId: installation.deviceId, appVersion: currentAppVersion(), platform: Platform.OS,
      }),
      signal: controller.signal,
    });

    return response.ok;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Reports at most one open per station day. The stored day is only written
 * after a successful request, so an offline start retries on the next one
 * instead of losing the day.
 */
export async function reportAppOpen(): Promise<void> {
  try {
    const today = stationDay(new Date());
    const lastReportedDay = await AsyncStorage.getItem(LAST_OPEN_DAY_KEY);

    if (!shouldReportOpen(lastReportedDay, today)) return;

    if (await post('open', {}) && await readDiagnosticsEnabled()) {
      await AsyncStorage.setItem(LAST_OPEN_DAY_KEY, today);
    }
  } catch {
    // A later foreground session retries the daily report.
  }
}

async function sendError(category: DiagnosticError): Promise<boolean> {
  try {
    return await post('error', { category });
  } catch {
    return false;
  }
}

/**
 * Wraps the React Native global handler instead of replacing it: the previous
 * one keeps owning the red box in development and the native log in release.
 * Only uncaught JavaScript errors are covered; native crashes and ANRs are
 * reported by Android Vitals in Play Console.
 */
export function installErrorReporting(): void {
  if (globalThis.__telemetryErrorHandlerInstalled) return;

  const errorUtils = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
  if (!errorUtils) return;

  const previousHandler = errorUtils.getGlobalHandler();
  const shouldSend = createSessionDeduper();

  errorUtils.setGlobalHandler((error: Error, isFatal?: boolean) => {
    try {
      const name: unknown = error?.name;
      const category = isDiagnosticError(name) ? name : 'Error';
      if (shouldSend(category)) {
        void sendError(category);
      }
    } finally {
      previousHandler(error, isFatal);
    }
  });

  globalThis.__telemetryErrorHandlerInstalled = true;
}

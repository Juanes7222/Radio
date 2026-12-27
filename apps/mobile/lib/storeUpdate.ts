import type { MobileUpdatePolicy } from '@radio/types';
import { PLAY_STORE_URL } from './playStore';

export type StoreUpdate =
  | { store: 'Google Play'; installed: number; available: number; url: string }
  | { store: 'App Store'; installed: string; available: string; url: string };

export type SubmissionFeature = 'prayer' | 'feedback';

export function requiresUpdate(
  update: StoreUpdate, policy: MobileUpdatePolicy | undefined, feature: SubmissionFeature,
): boolean {
  if (!policy) return false;
  if (update.store === 'Google Play') {
    const minimum = feature === 'prayer' ? policy.androidPrayer : policy.androidFeedback;
    return update.installed < minimum && minimum <= update.available;
  }
  const minimum = feature === 'prayer' ? policy.iosPrayer : policy.iosFeedback;
  return (compareVersions(minimum, update.installed) ?? 0) > 0 &&
    (compareVersions(minimum, update.available) ?? 1) <= 0;
}

export function playUpdate(installed: string | null, available: number | null): StoreUpdate | null {
  if (!installed || !/^[1-9]\d*$/.test(installed) || !available ||
      !Number.isSafeInteger(available) || available > 2_100_000_000 || available <= Number(installed)) {
    return null;
  }
  return { installed: Number(installed), available, store: 'Google Play', url: PLAY_STORE_URL };
}

function compareVersions(left: unknown, right: string): number | null {
  const valid = /^\d{1,8}(\.\d{1,8}){0,2}$/;
  if (typeof left !== 'string' || !valid.test(left) || !valid.test(right)) return null;
  const a = left.split('.').map(Number);
  const b = right.split('.').map(Number);
  for (let index = 0; index < 3; index++) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

export function appStoreUpdate(
  response: unknown, bundleId: string, installed: string, osVersion: string,
): StoreUpdate | null {
  if (!response || typeof response !== 'object' || !('results' in response) ||
      !Array.isArray(response.results)) return null;

  for (const app of response.results as unknown[]) {
    if (!app || typeof app !== 'object' || !('bundleId' in app) || app.bundleId !== bundleId ||
        !('trackId' in app) || typeof app.trackId !== 'number' || !Number.isSafeInteger(app.trackId) ||
        app.trackId <= 0 || !('version' in app) || typeof app.version !== 'string' ||
        (compareVersions(app.version, installed) ?? 0) <= 0) continue;
    if ('minimumOsVersion' in app && (compareVersions(app.minimumOsVersion, osVersion) ?? 1) > 0) continue;
    return {
      installed,
      available: app.version,
      store: 'App Store',
      url: `https://apps.apple.com/app/id${app.trackId}`,
    };
  }
  return null;
}

export function reminderKey(update: StoreUpdate, date: Date): string {
  return `${update.store}:${update.available}:${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

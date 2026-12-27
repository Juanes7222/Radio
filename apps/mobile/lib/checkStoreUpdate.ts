import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import { appStoreUpdate, playUpdate, type StoreUpdate } from './storeUpdate';

interface PlayUpdates {
  availableVersionCode(): Promise<number | null>;
}

async function checkPlay(installed: string | null, released: number): Promise<StoreUpdate | null> {
  const play = requireOptionalNativeModule<PlayUpdates>('PlayUpdates');
  if (play) return playUpdate(installed, await play.availableVersionCode());

  // Only compatible OTA clients built before PlayUpdates use the published release code.
  return playUpdate(installed, released);
}

async function checkApple(bundleId: string, installed: string): Promise<StoreUpdate | null> {
  const locale = Intl.DateTimeFormat().resolvedOptions().locale;
  const country = locale.match(/-([A-Z]{2})(?:-|$)/)?.[1] ?? 'CO';
  const url = `https://itunes.apple.com/lookup?bundleId=${encodeURIComponent(bundleId)}&country=${country}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, { signal: controller.signal, credentials: 'omit' });
    if (!response.ok) return null;
    return appStoreUpdate(await response.json(), bundleId, installed, String(Platform.Version));
  } finally {
    clearTimeout(timeout);
  }
}

export async function checkStoreUpdate(released: number): Promise<StoreUpdate | null> {
  if (__DEV__ || Platform.OS === 'web') return null;
  try {
    const app = await import('expo-application');
    if (app.applicationId !== 'com.lavozverdad.radio') return null;
    if (Platform.OS === 'android') return await checkPlay(app.nativeBuildVersion, released);
    if (Platform.OS === 'ios' && app.nativeApplicationVersion) {
      return await checkApple(app.applicationId, app.nativeApplicationVersion);
    }
  } catch {
    // A store outage or an unsupported build must never block playback.
  }
  return null;
}

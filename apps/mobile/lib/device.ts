import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Alert, Linking, Platform } from 'react-native';
import { DATA_POLICY_VERSION } from '@radio/types';
import { BACKEND_URL } from '@/constants/api';
import { privacyRequest } from '@/lib/privacyRequest';

const DEVICE_ID_KEY = '@radio/deviceId';
const FCM_TOKEN_KEY = '@radio/fcmToken';
const INSTALLATION_KEY = '@radio/installation';
const PUSH_ENABLED_KEY = '@radio/pushEnabled';
const PUSH_REVOCATION_KEY = '@radio/pushRevocationPending';

/**
 * Android channel every visible notification uses, local and server sent. It
 * must match `ANDROID_NOTIFICATION_CHANNEL_ID` on the backend and the
 * `defaultChannel` of the expo-notifications plugin in app.json. The alarm
 * feature keeps its own channel because it plays a different sound.
 */
export const NOTIFICATION_CHANNEL_ID = 'radio-announcements';
const NOTIFICATION_CHANNEL_NAME = 'Avisos de la emisora';

interface Installation {
  deviceId: string;
  token: string;
  previousHistoryUnavailable?: boolean;
}

function readInstallation(value: unknown): Installation {
  const record = value as Partial<Installation> | null;
  if (!record || typeof record.deviceId !== 'string' || typeof record.token !== 'string') {
    throw new Error('Invalid installation credentials');
  }
  return {
    deviceId: record.deviceId,
    token: record.token,
    ...(record.previousHistoryUnavailable === true ? { previousHistoryUnavailable: true } : {}),
  };
}

function requestInstallation(path: string, body: Record<string, string>, signal?: AbortSignal) {
  return fetch(`${BACKEND_URL}/api/devices/installation${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
}

async function recoverInstallation(deviceId: string): Promise<Installation | 'missing' | 'unavailable'> {
  const controller = new AbortController();
  let receive: (challenge: string | null) => void = () => {};
  const challenge = new Promise<string | null>((resolve) => { receive = resolve; });
  const listener = Notifications.addNotificationReceivedListener(({ request }) => {
    const data = request.content.data;
    if (data?.type === 'installation_recovery' && data.deviceId === deviceId && typeof data.challenge === 'string') {
      receive(data.challenge);
    }
  });
  const timeout = setTimeout(() => {
    controller.abort();
    receive(null);
  }, 12_000);
  try {
    const response = await requestInstallation('/recover', { deviceId }, controller.signal);
    if (response.status === 404) return 'missing';
    if (response.status === 409) return 'unavailable';
    if (response.status !== 202) throw new Error('Installation recovery unavailable');
    const proof = await challenge;
    if (!proof) throw new Error('Installation recovery timed out');
    const confirmation = await requestInstallation('/confirm', { challenge: proof }, controller.signal);
    if (!confirmation.ok) throw new Error('Installation recovery could not be verified');
    return readInstallation(await confirmation.json());
  } finally {
    clearTimeout(timeout);
    listener.remove();
  }
}

let pendingInstallation: Promise<Installation> | null = null;

export function getInstallation(): Promise<Installation> {
  pendingInstallation ??= loadInstallation().catch((error: unknown) => {
    pendingInstallation = null;
    throw error;
  });
  return pendingInstallation;
}

async function loadInstallation(): Promise<Installation> {
  const saved = await getExistingInstallation();
  if (saved) {
    const response = await privacyRequest('/devices/installation', {
      headers: { 'x-device-id': saved.deviceId, 'x-installation-token': saved.token },
    });
    if (response.ok) return saved;
    if (response.status !== 404) throw new Error('Installation verification failed');
    await clearInstallationStorage();
  }

  const legacyDeviceId = await AsyncStorage.getItem(DEVICE_ID_KEY);
  const recovery = legacyDeviceId ? await recoverInstallation(legacyDeviceId) : 'missing';
  let installation: Installation;
  if (typeof recovery === 'string') {
    const response = await requestInstallation('', {});
    if (!response.ok) throw new Error('Installation enrollment failed');
    installation = readInstallation(await response.json());
    if (recovery === 'unavailable') installation.previousHistoryUnavailable = true;
    await AsyncStorage.removeItem(FCM_TOKEN_KEY);
  } else {
    installation = recovery;
  }

  await AsyncStorage.multiSet([
    [DEVICE_ID_KEY, installation.deviceId],
    [INSTALLATION_KEY, JSON.stringify(installation)],
  ]);
  return installation;
}

export async function getExistingInstallation(): Promise<Installation | null> {
  const saved = await AsyncStorage.getItem(INSTALLATION_KEY);
  return saved ? readInstallation(JSON.parse(saved)) : null;
}

export async function getInstallationForHistory(): Promise<Installation | null> {
  const saved = await getExistingInstallation();
  if (saved) return saved;
  return (await AsyncStorage.getItem(DEVICE_ID_KEY)) ? getInstallation() : null;
}

export async function getInstallationForDeletion(): Promise<Installation | null> {
  const saved = await getExistingInstallation();
  if (saved) return saved;
  const legacyDeviceId = await AsyncStorage.getItem(DEVICE_ID_KEY);
  if (!legacyDeviceId) return null;
  const recovered = await recoverInstallation(legacyDeviceId);
  if (recovered === 'missing') return null;
  if (recovered === 'unavailable') throw new Error('Old installation could not be verified');
  return recovered;
}

function clearInstallationStorage(): Promise<void> {
  return AsyncStorage.multiRemove([DEVICE_ID_KEY, INSTALLATION_KEY, FCM_TOKEN_KEY, PUSH_ENABLED_KEY, PUSH_REVOCATION_KEY]);
}

export async function clearInstallation(): Promise<void> {
  const pushToken = await AsyncStorage.getItem(FCM_TOKEN_KEY);
  await clearInstallationStorage();
  pendingInstallation = null;
  if (pushToken) await Notifications.unregisterForNotificationsAsync().catch(() => {});
}

// The push token does not require display notification permission (the token
// itself is granted by the OS), so this never prompts the user. Features that
// rely on a visible notification request the permission when the user opts in
// to them, through ensureNotificationPermission().
export async function getFCMToken(): Promise<string | null> {
  try {
    const tokenData = await Notifications.getDevicePushTokenAsync();
    return tokenData.data;
  } catch {
    return null;
  }
}

/**
 * Creates the Android channel shared by program reminders and server pushes.
 * Android 13+ does not show the permission prompt until a channel exists, and
 * FCM needs it to keep messages out of its own fallback channel, which the
 * user cannot configure.
 */
export async function ensureNotificationChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync(NOTIFICATION_CHANNEL_ID, {
      name: NOTIFICATION_CHANNEL_NAME,
      importance: Notifications.AndroidImportance.HIGH,
      // `sound` is intentionally omitted. expo-notifications resolves every
      // value here as a custom res/raw resource and logs "Custom sound not
      // found" when it is not bundled; 'default' is not a raw resource name.
      // Omitting it falls back to Settings.System.DEFAULT_NOTIFICATION_URI,
      // which is the same sound the channel would end up with anyway.
      vibrationPattern: [0, 250, 250, 250],
    });
  } catch {
    // The channel is created again on the next start if this fails.
  }
}

/**
 * Requests the OS display permission needed to show push notifications in the
 * tray (Android 13+ and iOS). Fetching the push token does not request it, so
 * without this the FCM reminders are delivered but never displayed.
 */
export async function ensureNotificationPermission(): Promise<boolean> {
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.status === 'granted') return true;
    if (!current.canAskAgain) return false;

    const requested = await Notifications.requestPermissionsAsync();
    return requested.status === 'granted';
  } catch {
    return false;
  }
}

export async function requestProgramNotificationAccess(): Promise<boolean> {
  if (await ensureNotificationPermission()) return true;
  Alert.alert(
    'Notificaciones desactivadas',
    'Activa las notificaciones de la app para recibir los recordatorios de tus programas.',
    [
      { text: 'Ahora no', style: 'cancel' },
      { text: 'Abrir ajustes', onPress: () => { void Linking.openSettings(); } },
    ],
  );
  return false;
}

export async function readPushEnabled(): Promise<boolean> {
  return (await AsyncStorage.getItem(PUSH_ENABLED_KEY)) === DATA_POLICY_VERSION;
}

let pendingPushPreference = Promise.resolve();

function queuePushPreference(change: () => Promise<void>): Promise<void> {
  const saved = pendingPushPreference.then(change);
  pendingPushPreference = saved.catch(() => {});
  return saved;
}

export function setPushEnabled(enabled: boolean): Promise<void> {
  return queuePushPreference(() => savePushPreference(enabled));
}

async function savePushPreference(enabled: boolean): Promise<void> {
  if (!enabled) {
    await AsyncStorage.setItem(PUSH_REVOCATION_KEY, 'true');
    await AsyncStorage.multiRemove([PUSH_ENABLED_KEY, FCM_TOKEN_KEY]);
  }
  const installation = enabled ? await getInstallation() : await getExistingInstallation();
  if (installation) {
    const fcmToken = enabled ? await getFCMToken() : null;
    if (enabled && !fcmToken) throw new Error('Push token unavailable');
    const response = await privacyRequest('/devices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-installation-token': installation.token },
      body: JSON.stringify({
        deviceId: installation.deviceId,
        fcmToken,
        pushEnabled: enabled,
        adult: enabled,
        policyVersion: DATA_POLICY_VERSION,
        platform: Platform.OS === 'android' ? 'ANDROID' : 'IOS',
        appVersion: Constants.expoConfig?.version,
      }),
    });
    if (!response.ok && (enabled || response.status !== 404)) throw new Error('Push preference not saved');
    if (fcmToken) {
      await AsyncStorage.multiSet([[FCM_TOKEN_KEY, fcmToken], [PUSH_ENABLED_KEY, DATA_POLICY_VERSION]]);
    }
  }
  await AsyncStorage.removeItem(PUSH_REVOCATION_KEY);
  if (!enabled && installation) await Notifications.unregisterForNotificationsAsync().catch(() => {});
}

export function syncPushPermission(): Promise<void> {
  return queuePushPreference(async () => {
    if (await AsyncStorage.getItem(PUSH_REVOCATION_KEY)) {
      await savePushPreference(false);
      return;
    }
    if (!(await readPushEnabled())) return;
    const permission = await Notifications.getPermissionsAsync();
    if (permission.status !== 'granted') await savePushPreference(false);
    else {
      const token = await getFCMToken();
      if (token) await updateFCMToken(token);
    }
  });
}

export async function updateFCMToken(newToken: string): Promise<void> {
  if (!(await readPushEnabled()) || (await Notifications.getPermissionsAsync()).status !== 'granted') return;
  if ((await AsyncStorage.getItem(FCM_TOKEN_KEY)) === newToken) return;
  const installation = await getExistingInstallation();
  if (!installation) return;
  const response = await privacyRequest(`/devices/${installation.deviceId}/token`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-installation-token': installation.token },
    body: JSON.stringify({ fcmToken: newToken }),
  });
  if (response.ok && await readPushEnabled()) await AsyncStorage.setItem(FCM_TOKEN_KEY, newToken);
}

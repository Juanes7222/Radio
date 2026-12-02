import { useEffect, useState } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppState, StyleSheet } from 'react-native';
import TrackPlayer from 'react-native-track-player';
import { Ionicons } from '@expo/vector-icons';
import { useFonts } from 'expo-font';
import { Fraunces_600SemiBold } from '@expo-google-fonts/fraunces/600SemiBold';
import { Fraunces_700Bold } from '@expo-google-fonts/fraunces/700Bold';
import { InstrumentSans_400Regular } from '@expo-google-fonts/instrument-sans/400Regular';
import { InstrumentSans_500Medium } from '@expo-google-fonts/instrument-sans/500Medium';
import { InstrumentSans_600SemiBold } from '@expo-google-fonts/instrument-sans/600SemiBold';
import { InstrumentSans_700Bold } from '@expo-google-fonts/instrument-sans/700Bold';
import { IBMPlexMono_500Medium } from '@expo-google-fonts/ibm-plex-mono/500Medium';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { ReduceMotion, ReducedMotionConfig } from 'react-native-reanimated';
import { initTrackPlayer, PlaybackService } from '../service';
import { Colors } from '@/constants/theme';
import { FacebookLiveProvider } from '@/hooks/useFacebookLive';
import { StationPlayerProvider } from '@/hooks/useStationPlayer';
import { ProgramSubscriptionsProvider } from '@/hooks/useProgramSubscriptions';
import { PrayerAnswersProvider } from '@/hooks/usePrayerAnswers';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useNotificationNavigation } from '@/hooks/useNotificationNavigation';
import { ensureNotificationChannels, registerDevice, updateFCMToken } from '@/lib/device';
import { NoticeOverlay } from '@/components/NoticeOverlay';
import { MaintenanceScreen } from '@/components/MaintenanceScreen';
import { fetchMaintenanceStatus } from '@radio/api';
import { BACKEND_URL } from '@/constants/api';
import type { MaintenanceStatus } from '@radio/types';
import { PerfOverlay } from '@/components/PerfOverlay';
import { initPerf, markStartupStage } from '@/lib/perf';
import { installErrorReporting, reportAppOpen } from '@/lib/telemetryClient';
import { StationEventSource } from '@/lib/ssePolyfill';

const MAINTENANCE_POLL_INTERVAL_MS = 60_000;

// Polyfill global EventSource para useAzuraCast (packages/api usa EventSource global)
// En RN no existe por defecto. Ver apps/mobile/lib/ssePolyfill.ts para por qué
// esta implementación necesita fijar el fin de línea del stream.
if (typeof globalThis.EventSource === 'undefined') {
  (globalThis as unknown as { EventSource: typeof StationEventSource }).EventSource =
    StationEventSource as unknown as typeof globalThis.EventSource;
}

SplashScreen.preventAutoHideAsync();
initPerf();
// Installed before the first render so a failure during startup is reported.
installErrorReporting();

// registerPlaybackService debe ejecutarse una sola vez en toda la vida del proceso.
// Fast Refresh re-ejecuta este módulo y sin guard provocaría
// "registerHeadlessTask called multiple times for same key 'TrackPlayer'".
declare global {
  var __trackPlayerRegistered: boolean | undefined;
}
if (!globalThis.__trackPlayerRegistered) {
  try {
    TrackPlayer.registerPlaybackService(() => PlaybackService);
    globalThis.__trackPlayerRegistered = true;
  } catch (e) {
    console.warn('[TrackPlayer] registerPlaybackService failed:', e);
  }
}

export default function RootLayout() {
  const reduceMotion = useReducedMotion();
  const prayerTransition = { animation: reduceMotion ? 'none' : 'fade', animationDuration: 200 } as const;
  const [fontsLoaded, fontError] = useFonts({
    ...Ionicons.font,
    Fraunces_600SemiBold,
    Fraunces_700Bold,
    InstrumentSans_400Regular,
    InstrumentSans_500Medium,
    InstrumentSans_600SemiBold,
    InstrumentSans_700Bold,
    IBMPlexMono_500Medium,
  });
  const [appIsReady, setAppIsReady] = useState(false);
  const [maintenance, setMaintenance] = useState<MaintenanceStatus | null>(null);

  useNotificationNavigation();

  useEffect(() => {
    async function prepareApp() {
      // The check runs alongside the audio bootstrap and never throws: an
      // unavailable backend answers `unknown`, which renders the app.
      const maintenanceCheck = fetchMaintenanceStatus(BACKEND_URL, 2500);
      try {
        if (fontsLoaded) markStartupStage('fonts_loaded');
        await initTrackPlayer();
        markStartupStage('trackplayer_ready');
        // Android needs the channel before the push token is fetched and before
        // the permission prompt can appear.
        await ensureNotificationChannels();
        // Telemetry is independent of the first frame and the audio: it runs in
        // the background and never delays the splash.
        void reportAppOpen();
        // Device registration is not required for first frame or audio.
        // It runs in the background so slow networks or missing push
        // services never delay the splash. Failures retry on next cold
        // start and on push-token updates.
        registerDevice()
          .then(() => markStartupStage('device_registered'))
          .catch((e) => console.warn('[Device] background registration failed:', e));
      } catch (e) {
        console.warn('Error durante la inicializacion:', e);
      } finally {
        // The splash hides only after the answer: the maintenance screen is the
        // first frame, not something that replaces the app one tick later.
        const check = await maintenanceCheck;
        if (check.state === 'enabled') setMaintenance(check.status);

        setAppIsReady(true);
        await SplashScreen.hideAsync();
        markStartupStage('splash_hidden');
      }
    }
    if (fontsLoaded || fontError) {
      void prepareApp();
    }
  }, [fontsLoaded, fontError]);

  // Check immediately on foreground and poll only while the app is active.
  useEffect(() => {
    if (!appIsReady) return;

    let interval: ReturnType<typeof setInterval> | null = null;
    let requestInFlight = false;

    const refreshMaintenance = async () => {
      if (requestInFlight) return;

      requestInFlight = true;
      try {
        const check = await fetchMaintenanceStatus(BACKEND_URL, 2500);
        if (check.state === 'enabled') setMaintenance(check.status);
        if (check.state === 'disabled') setMaintenance(null);
      } finally {
        requestInFlight = false;
      }
    };

    const startPolling = () => {
      if (interval !== null) return;

      void refreshMaintenance();
      interval = setInterval(() => void refreshMaintenance(), MAINTENANCE_POLL_INTERVAL_MS);
    };

    const stopPolling = () => {
      if (interval === null) return;

      clearInterval(interval);
      interval = null;
    };

    if (AppState.currentState === 'active') startPolling();

    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') startPolling();
      else stopPolling();
    });

    return () => {
      stopPolling();
      subscription.remove();
    };
  }, [appIsReady]);

  useEffect(() => {
    const sub = Notifications.addPushTokenListener((tokenData) => {
      const token = tokenData.data;
      if (token && typeof token === 'string') {
        updateFCMToken(token);
      }
    });
    return () => sub.remove();
  }, []);

  if (!appIsReady) {
    return null;
  }

  return (
    <GestureHandlerRootView style={styles.root}>
      {/* Applies the system "remove animations" setting to every Reanimated
          animation in the app, not only to the ones that ask for it. */}
      <ReducedMotionConfig mode={ReduceMotion.System} />
      <SafeAreaProvider>
        <FacebookLiveProvider>
          <ProgramSubscriptionsProvider>
            <StationPlayerProvider>
              <PrayerAnswersProvider>
                {/* Modal children render in the portal host, so every provider
                    a sheet reads must sit above this one. */}
                <BottomSheetModalProvider>
                  {maintenance ? (
                    <MaintenanceScreen status={maintenance} />
                  ) : (
                    <>
                      <Stack
                        screenOptions={{
                          headerShown: false,
                          contentStyle: { backgroundColor: Colors.background },
                        }}
                      >
                        <Stack.Screen name="(tabs)" />
                        <Stack.Screen name="prayer/compose" options={prayerTransition} />
                        <Stack.Screen name="prayer-history" options={prayerTransition} />
                        <Stack.Screen name="prayer/[id]" options={prayerTransition} />
                      </Stack>
                      <NoticeOverlay />
                    </>
                  )}
                </BottomSheetModalProvider>
              </PrayerAnswersProvider>
            </StationPlayerProvider>
          </ProgramSubscriptionsProvider>
        </FacebookLiveProvider>
        {__DEV__ && process.env.EXPO_PUBLIC_SHOW_PERF_OVERLAY === '1' && <PerfOverlay />}
        <StatusBar style="light" />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  // Opaque on purpose. Every navigator layer below this one is transparent by
  // default, so an unpainted frame — react-native-screens detaching the outgoing
  // tab before the incoming one attaches — falls through to the native window,
  // which is white. This is the floor that keeps such a frame ink-coloured.
  root: { flex: 1, backgroundColor: Colors.background },
});

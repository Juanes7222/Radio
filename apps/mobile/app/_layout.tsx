import { Activity, useEffect, useState } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AppState, BackHandler, StyleSheet, View } from 'react-native';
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
import { StoreUpdateProvider } from '@/hooks/useStoreUpdate';
import { useOffline } from '@/hooks/useOffline';
import { useNotificationNavigation } from '@/hooks/useNotificationNavigation';
import { ensureNotificationChannels, syncPushPermission, updateFCMToken } from '@/lib/device';
import { NoticeOverlay } from '@/components/NoticeOverlay';
import { MaintenanceScreen } from '@/components/MaintenanceScreen';
import { ServiceNotice } from '@/components/ServiceNotice';
import { useServiceAvailability } from '@radio/api';
import { BACKEND_URL } from '@/constants/api';
import { SERVICE_MESSAGES } from '@radio/types';
import { PerfOverlay } from '@/components/PerfOverlay';
import { initPerf, markStartupStage } from '@/lib/perf';
import { reportAppOpen, retryDiagnosticsRevocation } from '@/lib/telemetryClient';
import { installErrorReporting, offerPendingFailureReport } from '@/lib/failureReport';
import { StationEventSource } from '@/lib/ssePolyfill';

// Polyfill global EventSource para useAzuraCast (packages/api usa EventSource global)
// En RN no existe por defecto. Ver apps/mobile/lib/ssePolyfill.ts para por qué
// esta implementación necesita fijar el fin de línea del stream.
if (typeof globalThis.EventSource === 'undefined') {
  (globalThis as unknown as { EventSource: typeof StationEventSource }).EventSource =
    StationEventSource as unknown as typeof globalThis.EventSource;
}

SplashScreen.preventAutoHideAsync();
initPerf();
// Install before the first render so startup failures can leave a draft.
installErrorReporting();

export { AppFailureScreen as ErrorBoundary } from '@/components/AppFailureScreen';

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
  const [playerReady, setPlayerReady] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');
  const offline = useOffline();
  const availability = useServiceAvailability(BACKEND_URL, foreground, offline);
  const { maintenance, stationOpened, result, checking, announcement, checkNow } = availability;
  const serviceState = offline ? 'offline' : checking ? 'checking' : result === 'unknown' ? 'unavailable' : null;

  useNotificationNavigation();

  useEffect(() => {
    async function preparePlayer() {
      try {
        await initTrackPlayer();
        markStartupStage('trackplayer_ready');
      } catch (e) {
        console.warn('Error durante la inicializacion:', e);
      } finally {
        setPlayerReady(true);
      }
    }
    void preparePlayer();
  }, []);

  useEffect(() => {
    if (fontsLoaded) markStartupStage('fonts_loaded');
  }, [fontsLoaded]);

  useEffect(() => {
    void reportAppOpen();
    void ensureNotificationChannels();
    void syncPushPermission().catch(() => {});
    void retryDiagnosticsRevocation().catch(() => {});
  }, []);

  const availabilityResolved = result !== 'pending' || offline;
  useEffect(() => {
    if (availabilityResolved) markStartupStage('maintenance_resolved');
  }, [availabilityResolved]);

  const readyToRender = playerReady && (fontsLoaded || Boolean(fontError)) && availabilityResolved;
  useEffect(() => {
    let active = true;
    function offerReport(): void {
      if (!readyToRender) return;
      void offerPendingFailureReport(() => active && AppState.currentState === 'active').catch(() => {});
    }

    if (readyToRender) {
      void SplashScreen.hideAsync().then(() => {
        markStartupStage('splash_hidden');
        if (active) offerReport();
      }).catch(() => {});
    }

    const subscription = AppState.addEventListener('change', (state) => {
      setForeground(state === 'active');
      if (state !== 'active') return;
      void syncPushPermission().catch(() => {});
      void retryDiagnosticsRevocation().catch(() => {});
      void reportAppOpen();
      offerReport();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [readyToRender]);

  const blocked = Boolean(maintenance);
  useEffect(() => {
    if (!blocked) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, [blocked]);

  useEffect(() => {
    const sub = Notifications.addPushTokenListener((tokenData) => {
      const token = tokenData.data;
      if (token && typeof token === 'string') {
        void updateFCMToken(token).catch(() => {});
      }
    });
    return () => sub.remove();
  }, []);

  if (!availabilityResolved) {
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
            <StationPlayerProvider suspended={blocked} offline={offline} playerReady={playerReady}>
              {readyToRender && <PrayerAnswersProvider>
                {/* Modal children render in the portal host, so every provider
                    a sheet reads must sit above this one. */}
                <BottomSheetModalProvider>
                  {maintenance && (
                    <MaintenanceScreen status={maintenance} offline={offline} unverified={result === 'unknown'}
                      checking={checking} announcement={announcement} onCheck={checkNow}
                    />
                  )}
                  {stationOpened && <Activity mode={blocked ? 'hidden' : 'visible'}>
                    <View style={styles.navigation}>
                      <StoreUpdateProvider policy={availability.mobileUpdates} offline={offline}>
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
                      </StoreUpdateProvider>
                      {(serviceState || announcement) && (
                        <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.serviceStatus}>
                          <ServiceNotice state={serviceState ?? 'restored'}
                            message={serviceState ? SERVICE_MESSAGES[serviceState] : announcement}
                            action={serviceState === 'unavailable' ? { label: 'Comprobar estado', run: checkNow } : undefined}
                          />
                        </SafeAreaView>
                      )}
                      <NoticeOverlay />
                    </View>
                  </Activity>}
                </BottomSheetModalProvider>
              </PrayerAnswersProvider>}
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
  navigation: { flex: 1 },
  serviceStatus: { backgroundColor: Colors.inkElevated },
});

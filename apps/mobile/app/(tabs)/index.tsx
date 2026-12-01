import { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  Linking,
  ScrollView,
  Share,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn } from 'react-native-reanimated';
import { ShimmerBox } from '@/components/ui/Shimmer';
import { DialVivo } from '@/components/player/DialVivo';
import { PlayerControls } from '@/components/PlayerControls';
import { FacebookLivePlayer } from '@/components/FacebookLivePlayer';
import { BiblePanel } from '@/components/bible/BiblePanel';
import { ConnectionBanner } from '@/components/player/ConnectionBanner';
import { PlayerTopBar } from '@/components/player/PlayerTopBar';
import { ListeningOptionsSheet } from '@/components/player/ListeningOptionsSheet';
import { SleepTimerSheet } from '@/components/player/SleepTimerSheet';
import type { StreamQuality } from '@radio/types';
// Recordatorios deshabilitados temporalmente - codigo conservado en components/player/ReminderBanner.tsx
// import { ReminderBanner } from '@/components/player/ReminderBanner';
import { NowPlayingInfo } from '@/components/player/NowPlayingInfo';
import { SleepTimerBubble } from '@/components/player/SleepTimerBubble';
import { LiveBadge } from '@/components/LiveBadge';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useBottomTabBarHeight } from 'expo-router/js-tabs';
// import { useNotificationReminder } from '@/hooks/useNotificationReminder'; // deshabilitado
import { useAlarmClock } from '@/hooks/useAlarmClock';
import { AlarmModal } from '@/components/AlarmModal';
import {
  useFavoriteNotify,
  loadFavoriteSongKeys,
  saveFavoriteSongKeys,
} from '@/hooks/useFavoriteNotify';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';
import { CONTENT_MAX_WIDTH } from '@/lib/responsive';
import { incrementPlayerRenders } from '@/lib/perf';
import { useStationPlayer } from '@/hooks/useStationPlayer';
import { buildPlayStoreUrl } from '@/lib/playStore';

/** Tagged so Play Console attributes the install to a share from the player. */
const PLAY_STORE_SHARE_URL = buildPlayStoreUrl({
  source: 'app',
  medium: 'share',
  campaign: 'player_share',
});

export default function PlayerScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width, height, fontScale } = useWindowDimensions();
  const tabBarHeight = useBottomTabBarHeight();
  const usableWidth = width - insets.left - insets.right;
  const usableHeight = height - insets.top - tabBarHeight;
  const horizontalInsets = { paddingLeft: insets.left, paddingRight: insets.right };
  const [viewportHeight, setViewportHeight] = useState(0);
  const [headerHeight, setHeaderHeight] = useState(0);
  const [trackDetailsHeight, setTrackDetailsHeight] = useState(0);
  const [controlsHeight, setControlsHeight] = useState(0);
  const availableHeight = Math.min(viewportHeight || usableHeight, usableHeight);
  const compact = availableHeight < 620;
  const sectionGap = compact ? Spacing.sm + Spacing.xs : Spacing.lg;
  const sectionPadding = compact ? Spacing.sm : Spacing.md;
  const reservedHeight = (headerHeight || 60) + (trackDetailsHeight || 96 * fontScale)
    + (controlsHeight || 84) + Spacing.sm + Spacing.md + sectionPadding + 2 * sectionGap;
  const vinylSize = Math.min(
    usableWidth * 0.75,
    288,
    Math.max(112, availableHeight - reservedHeight),
  );

  const {
    data, isLoading, error, refresh, song, title, artist, isPreaching, artworkUri,
    availableQualities, quality, setQuality, streamUrl, audio, liveUrl, sleepTimer, exactAlarmGranted,
  } = useStationPlayer();
  const { isPlaying, isBuffering, error: audioError, reconnectAttempt, toggle, play } = audio;
  const isLiveBroadcast = !error && data?.live?.is_live === true;
  const presenterArtworkUri = isLiveBroadcast ? data.live.art : null;
  const displayArtist = artist || (isLiveBroadcast ? data.live.streamer_name : null) || '';

  useEffect(() => {
    incrementPlayerRenders();
  });

  const [showBible, setShowBible] = useState(false);
  const [hasOpenedBible, setHasOpenedBible] = useState(false);
  const [showAlarmMenu, setShowAlarmMenu] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [showSleepMenu, setShowSleepMenu] = useState(false);

  useEffect(() => {
    if (showBible) {
      setHasOpenedBible(true);
    }
  }, [showBible]);

  const { alarms, saveAlarm, updateAlarm, removeAlarm, toggleAlarm } = useAlarmClock();

  const { autoplay, bible } = useLocalSearchParams<{ autoplay?: string; bible?: string }>();
  const autoplayHandledRef = useRef(false);

  useEffect(() => {
    if (bible !== '1') return;
    setShowBible(true);
    router.setParams({ bible: undefined });
  }, [bible, router]);

  // Alarm notification tapped while app was closed: start the stream.
  useEffect(() => {
    if (autoplay !== '1') {
      autoplayHandledRef.current = false;
      return;
    }
    if (!streamUrl || autoplayHandledRef.current) return;
    autoplayHandledRef.current = true;
    void play();
  }, [autoplay, streamUrl, play]);

  const [favoriteSongKeys, setFavoriteSongKeys] = useState<string[]>([]);

  useEffect(() => {
    loadFavoriteSongKeys().then(setFavoriteSongKeys);
  }, []);

  const currentSongKey = song
    ? `${song.artist}::${song.title}`.toLowerCase()
    : null;
  const isFavorite = currentSongKey
    ? favoriteSongKeys.some((k) => k.toLowerCase() === currentSongKey)
    : false;

  const toggleFavorite = useCallback(async () => {
    if (!currentSongKey) return;
    const next = isFavorite
      ? favoriteSongKeys.filter((k) => k.toLowerCase() !== currentSongKey)
      : [...favoriteSongKeys, currentSongKey];
    setFavoriteSongKeys(next);
    await saveFavoriteSongKeys(next);
  }, [currentSongKey, isFavorite, favoriteSongKeys]);

  const currentSongForNotify = song
    ? { id: song.id, title: song.title, artist: song.artist, art: song.art }
    : null;
  const { isEnabled: notifyEnabled, enable: enableNotify, disable: disableNotify } =
    useFavoriteNotify(currentSongForNotify, favoriteSongKeys);

  // Recordatorios deshabilitados - hook conservado en hooks/useNotificationReminder.ts
  // const { showReminder, dismissReminder, dismissReminderForever } = useNotificationReminder();
  const handleShare = useCallback(async () => {
    const media = displayArtist ? `"${title}" de ${displayArtist}` : `"${title}"`;
    const listening = liveUrl || !song ? 'La Voz de la Verdad' : `${media} en La Voz de la Verdad`;
    const message = `Estoy escuchando ${listening}.\n\nDescarga la app gratis y escúchala donde quieras:\n${PLAY_STORE_SHARE_URL}`;
    await Share.share({ message });
  }, [displayArtist, liveUrl, song, title]);

  const handleQualitySelect = useCallback(
    (next: StreamQuality) => {
      setQuality(next);
      setShowOptions(false);
    },
    [setQuality, setShowOptions],
  );

  const handleToggleNotify = useCallback(async () => {
    if (notifyEnabled) {
      disableNotify();
      return;
    }
    const { granted, canAskAgain } = await enableNotify();
    if (!granted) {
      if (!canAskAgain) {
        Alert.alert(
          'Activar notificaciones',
          'Has denegado las notificaciones. Para recibir alertas cuando suene una canción favorita, activa los permisos en los ajustes de la aplicación.',
          [
            { text: 'Ahora no', style: 'cancel' },
            { text: 'Abrir ajustes', onPress: () => Linking.openSettings() },
          ]
        );
      } else {
        Alert.alert(
          'Notificaciones necesarias',
          'Para saber cuando suene tu música favorita o un programa necesitamos el permiso.',
          [{ text: 'Entendido', style: 'default' }]
        );
      }
    }
  }, [notifyEnabled, enableNotify, disableNotify]);

  const hasPlaybackAlert = Boolean(audioError) || reconnectAttempt > 0;
  const isConnecting = isBuffering || reconnectAttempt > 0;
  const visualizerState = isConnecting ? 'connecting'
    : hasPlaybackAlert ? 'inactive'
      : isPlaying ? 'playing'
        : streamUrl ? 'paused' : 'inactive';
  const playbackLabel = isBuffering ? 'Conectando…' : !streamUrl ? 'Emisión no disponible' : null;

  if (isLoading || (error && !data)) {
    return (
      <View style={[styles.container, horizontalInsets, { paddingTop: insets.top }]}>
        <LinearGradient colors={[Colors.ink, Colors.backgroundAlt, Colors.ink]} style={StyleSheet.absoluteFill} />
        <ScrollView contentContainerStyle={styles.center}>
          {isLoading ? (
            <>
              <DialVivo size={Math.min(usableWidth * 0.75, 224)} visualizerState="connecting" />
              <Text accessibilityLiveRegion="polite" style={styles.loadingText}>Cargando la emisión…</Text>
              <Animated.View entering={FadeIn.delay(120).duration(260)} style={styles.skeletonRow}>
                <ShimmerBox style={styles.skeletonLine} borderRadius={6} />
                <ShimmerBox style={[styles.skeletonLine, styles.skeletonLineShort]} borderRadius={6} />
              </Animated.View>
            </>
          ) : (
            <>
              <View style={styles.errorIconWrap}>
                <Ionicons name="wifi-outline" size={40} color={Colors.tally} />
              </View>
              <Text style={styles.errorText}>{error}</Text>
              <Text style={styles.errorHint}>Reintentamos automáticamente cuando vuelva la señal</Text>
              <TouchableOpacity
                onPress={() => void refresh()}
                style={styles.retryButton}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Reintentar conexión"
              >
                <Ionicons name="refresh" size={16} color={Colors.textOnSignal} />
                <Text style={styles.retryButtonText}>Reintentar ahora</Text>
              </TouchableOpacity>
            </>
          )}
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={[styles.container, horizontalInsets, { paddingTop: insets.top }]}>
      <LinearGradient
        colors={[Colors.ink, Colors.backgroundAlt, Colors.ink]}
        locations={[0.08, 0.45, 1]}
        style={StyleSheet.absoluteFill}
      />

      <ScrollView
        style={styles.scrollContainer}
        contentContainerStyle={styles.scrollContent}
        onLayout={(event) => setViewportHeight(Math.floor(event.nativeEvent.layout.height))}
      >
        <View style={styles.header} onLayout={(event) => setHeaderHeight(Math.ceil(event.nativeEvent.layout.height))}>
          <PlayerTopBar
            onOpenBible={() => setShowBible(true)}
            onOpenOptions={() => setShowOptions(true)}
          />
        </View>

        <View style={[styles.centerSection, { gap: sectionGap, paddingTop: sectionPadding }]}>
          {liveUrl ? (
            <FacebookLivePlayer liveUrl={liveUrl} />
          ) : vinylSize >= 48 ? (
            <DialVivo
              artworkUri={artworkUri}
              presenterArtworkUri={presenterArtworkUri}
              size={vinylSize}
              isLive={isLiveBroadcast}
              visualizerState={visualizerState}
              track={!error ? data?.now_playing : undefined}
            />
          ) : null}

          {!liveUrl && (
            <View
              style={styles.trackDetails}
              onLayout={(event) => setTrackDetailsHeight(Math.ceil(event.nativeEvent.layout.height))}
            >
              {(isLiveBroadcast || isPreaching) && (
                <LiveBadge isLive={isLiveBroadcast} isPreaching={isPreaching} />
              )}
              <NowPlayingInfo title={title} artist={displayArtist} isPreaching={isPreaching} compact={compact} />
            </View>
          )}

          <View
            style={styles.controlsSection}
            onLayout={(event) => setControlsHeight(Math.ceil(event.nativeEvent.layout.height))}
          >
            <PlayerControls
              isPlaying={isPlaying}
              isBuffering={isConnecting}
              canPlay={Boolean(streamUrl)}
              isFavorite={isFavorite}
              onTogglePlay={toggle}
              onToggleFavorite={toggleFavorite}
              onShare={handleShare}
            />
            {!liveUrl && !hasPlaybackAlert && playbackLabel && (
              <Text accessibilityLiveRegion="polite" style={styles.playbackStatus}>{playbackLabel}</Text>
            )}
            <ConnectionBanner
              reconnectAttempt={reconnectAttempt}
              error={audioError}
              metadataError={error && data ? 'No pudimos actualizar la información de la emisora.' : null}
            />
            {sleepTimer.endTime !== null && (
              <SleepTimerBubble
                endTime={sleepTimer.endTime}
                totalSeconds={sleepTimer.totalSeconds}
                onPress={() => setShowSleepMenu(true)}
                onCancel={sleepTimer.cancel}
              />
            )}
          </View>
        </View>
      </ScrollView>

      <ListeningOptionsSheet
        visible={showOptions}
        onClose={() => setShowOptions(false)}
        notifyEnabled={notifyEnabled}
        onToggleCurrent={handleToggleNotify}
        currentSongTitle={title}
        exactAlarmGranted={exactAlarmGranted}
        alarmsCount={alarms.length}
        quality={quality}
        availableQualities={availableQualities.length > 0 ? availableQualities : ['128']}
        onSelectQuality={handleQualitySelect}
        sleepTimerActive={sleepTimer.isActive}
        onOpenSleepTimer={() => {
          setShowOptions(false);
          setShowSleepMenu(true);
        }}
        onOpenAlarms={() => {
          setShowOptions(false);
          setShowAlarmMenu(true);
        }}
      />

      <SleepTimerSheet
        visible={showSleepMenu}
        onClose={() => setShowSleepMenu(false)}
        isActive={sleepTimer.isActive}
        endTime={sleepTimer.endTime}
        onSelectPreset={(minutes) => {
          sleepTimer.start(minutes);
          setShowSleepMenu(false);
        }}
        onCancel={() => {
          sleepTimer.cancel();
          setShowSleepMenu(false);
        }}
      />

      <AlarmModal
        visible={showAlarmMenu}
        alarms={alarms}
        onClose={() => setShowAlarmMenu(false)}
        onSave={saveAlarm}
        onUpdate={updateAlarm}
        onRemove={removeAlarm}
        onToggle={toggleAlarm}
      />

      {hasOpenedBible && (
        <BiblePanel isOpen={showBible} onClose={() => setShowBible(false)} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },

  scrollContainer: { flex: 1 },
  header: { width: '100%', maxWidth: CONTENT_MAX_WIDTH },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.md,
  },

  center: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
  },
  skeletonRow: { gap: 8, alignItems: 'center', marginTop: Spacing.md },
  skeletonLine: { width: 160, height: 10, borderRadius: 6, backgroundColor: Colors.surfaceGlass, opacity: 0.9 },
  skeletonLineShort: { width: 110, opacity: 0.6 },
  loadingText: { fontFamily: Fonts.bodyMedium, fontSize: 16, lineHeight: 22, color: Colors.textMuted, textAlign: 'center' },
  errorText: { fontFamily: Fonts.bodySemi, fontSize: 16, lineHeight: 22, color: Colors.text, textAlign: 'center', maxWidth: 280 },
  errorHint: { fontFamily: Fonts.bodyRegular, fontSize: 13, lineHeight: 18, color: Colors.textMuted, textAlign: 'center', maxWidth: 260 },
  errorIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 16,
    backgroundColor: Colors.tallyMuted,
    borderWidth: 1,
    borderColor: Colors.tallyGlow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.signalFill,
    borderRadius: Radii.full,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm + 2,
    minHeight: 48,
    marginTop: Spacing.xs,
  },
  retryButtonText: {
    color: Colors.textOnSignal,
    fontFamily: Fonts.bodyBold,
    fontSize: 14,
    flexShrink: 1,
  },

  centerSection: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
  },
  trackDetails: {
    width: '100%',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  playbackStatus: {
    fontFamily: Fonts.bodyMedium,
    fontSize: 13,
    lineHeight: 18,
    color: Colors.textMuted,
    textAlign: 'center',
  },
  controlsSection: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignItems: 'center',
    gap: Spacing.sm,
  },
});

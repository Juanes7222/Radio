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
import Animated, { Easing, FadeIn } from 'react-native-reanimated';
import { ShimmerBox } from '@/components/ui/Shimmer';
import { ConnectingDial } from '@/components/player/ConnectingDial';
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
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
// import { useNotificationReminder } from '@/hooks/useNotificationReminder'; // deshabilitado
import { useAlarmClock } from '@/hooks/useAlarmClock';
import { AlarmModal } from '@/components/AlarmModal';
import {
  useFavoriteNotify,
  loadFavoriteSongKeys,
  saveFavoriteSongKeys,
} from '@/hooks/useFavoriteNotify';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';
import { clamp, CONTENT_MAX_WIDTH } from '@/lib/responsive';
import { incrementPlayerRenders } from '@/lib/perf';
import { useStationPlayer } from '@/hooks/useStationPlayer';
import { formatTrackTime } from '@/lib/time';
import { buildPlayStoreUrl } from '@/lib/playStore';

/** Tagged so Play Console attributes the install to a share from the player. */
const PLAY_STORE_SHARE_URL = buildPlayStoreUrl({
  source: 'app',
  medium: 'share',
  campaign: 'player_share',
});

export default function PlayerScreen() {
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const usableWidth = width - insets.left - insets.right;
  const usableHeight = height - insets.top - insets.bottom;
  const vinylSize = clamp(Math.min(usableWidth * 0.46, usableHeight * 0.34 / fontScale), 108, 196);
  const horizontalInsets = { paddingLeft: insets.left, paddingRight: insets.right };

  const [isFocused, setIsFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => setIsFocused(false);
    }, [])
  );

  const {
    data, isLoading, error, refresh, song, title, artist, isPreaching, artworkUri,
    availableQualities, quality, setQuality, streamUrl, audio, liveUrl, sleepTimer, exactAlarmGranted,
  } = useStationPlayer();
  const { isPlaying, isBuffering, error: audioError, reconnectAttempt, toggle, play } = audio;
  const currentTrack = data?.now_playing;
  const trackDuration = currentTrack?.duration ?? 0;
  const trackElapsed = clamp(currentTrack?.elapsed ?? 0, 0, trackDuration);
  const trackProgress = !liveUrl && !isPreaching && trackDuration > 0 ? trackElapsed / trackDuration : null;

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

  const { autoplay } = useLocalSearchParams<{ autoplay?: string }>();
  const autoplayHandledRef = useRef(false);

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
  const listenersCount = data?.listeners?.current ?? 0;

  const handleShare = useCallback(async () => {
    // The stream URL is not useful for sharing: the Play Store link promotes
    // the app itself and points Android users to a real install.
    const appLink = PLAY_STORE_SHARE_URL;
    const message = title
      ? `Estoy escuchando "${title}" de ${artist} en vivo en La Voz de la Verdad.\n\nDescarga la app gratis y escúchala donde quieras:\n${appLink}`
      : `Estoy escuchando La Voz de la Verdad en vivo.\n\nDescarga la app gratis y escúchala donde quieras:\n${appLink}`;
    await Share.share({ message });
  }, [title, artist]);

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
  const playbackLabel = isBuffering ? 'Conectando con la emisora…'
    : streamUrl ? 'En pausa' : 'Emisión no disponible';

  if (isLoading || (error && !data)) {
    return (
      <View style={[styles.container, horizontalInsets, { paddingTop: insets.top }]}>
        <LinearGradient colors={[Colors.ink, Colors.inkSoft, Colors.ink]} style={StyleSheet.absoluteFill} />
        <ScrollView contentContainerStyle={styles.center}>
          {isLoading ? (
            <>
              <Animated.View entering={FadeIn.duration(280).easing(Easing.bezier(0.16, 1, 0.3, 1))}>
                <ConnectingDial />
              </Animated.View>
              <Text accessibilityLiveRegion="polite" style={styles.loadingText}>Conectando con la emisora…</Text>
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
        colors={[Colors.ink, Colors.inkSoft, Colors.ink]}
        locations={[0, 0.5, 1]}
        style={StyleSheet.absoluteFill}
      />

      <ScrollView style={styles.scrollContainer} contentContainerStyle={styles.scrollContent}>
        <PlayerTopBar
          onOpenBible={() => setShowBible(true)}
          onOpenOptions={() => setShowOptions(true)}
        />

        <View style={styles.centerSection}>
          {liveUrl ? (
            <FacebookLivePlayer liveUrl={liveUrl} />
          ) : (
            <DialVivo
              artworkUri={artworkUri}
              isPlaying={isPlaying && isFocused}
              isPreaching={isPreaching}
              size={vinylSize}
              progress={trackProgress}
              songId={data?.now_playing.sh_id ?? null}
            />
          )}

          <NowPlayingInfo title={title} artist={artist} isPreaching={isPreaching} />
          {trackProgress !== null && (
            <Text style={styles.trackTime}>
              {formatTrackTime(trackElapsed)} / {formatTrackTime(trackDuration)} · Avance estimado
            </Text>
          )}
        </View>

        <View style={styles.controlsSection}>
          <ConnectionBanner
            reconnectAttempt={reconnectAttempt}
            error={audioError}
            metadataError={error && data ? 'No pudimos actualizar la información de la emisora.' : null}
          />
          {!liveUrl && !hasPlaybackAlert && (
            isPlaying && !isBuffering ? (
              <LiveBadge listenersCount={listenersCount} showListeners />
            ) : (
              <Text accessibilityLiveRegion="polite" style={styles.playbackStatus}>{playbackLabel}</Text>
            )
          )}
          {sleepTimer.endTime !== null && (
            <SleepTimerBubble
              endTime={sleepTimer.endTime}
              totalSeconds={sleepTimer.totalSeconds}
              onPress={() => setShowSleepMenu(true)}
              onCancel={sleepTimer.cancel}
            />
          )}
          <PlayerControls
            isPlaying={isPlaying}
            isBuffering={isBuffering || reconnectAttempt > 0}
            canPlay={Boolean(streamUrl)}
            isFavorite={isFavorite}
            onTogglePlay={toggle}
            onToggleFavorite={toggleFavorite}
            onShare={handleShare}
          />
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
    backgroundColor: Colors.background,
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
    borderColor: 'rgba(255,59,58,0.18)',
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
    paddingVertical: Spacing.md,
    gap: Spacing.sm,
  },
  trackTime: {
    fontFamily: Fonts.bodyRegular,
    fontSize: 13,
    lineHeight: 18,
    color: Colors.textMuted,
    textAlign: 'center',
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

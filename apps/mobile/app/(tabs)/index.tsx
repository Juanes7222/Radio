import { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Alert,
  Linking,
  ScrollView,
  Share,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DialVivo } from '@/components/player/DialVivo';
import { PlayerControls } from '@/components/PlayerControls';
import { FacebookLivePlayer } from '@/components/FacebookLivePlayer';
import { BiblePanel } from '@/components/bible/BiblePanel';
import { ConnectionBanner } from '@/components/player/ConnectionBanner';
import { PlayerTopBar } from '@/components/player/PlayerTopBar';
import { StoreUpdateNotice } from '@/components/StoreUpdateNotice';
import { useStoreUpdate } from '@/hooks/useStoreUpdate';
import { ListeningOptionsSheet } from '@/components/player/ListeningOptionsSheet';
import { SleepTimerSheet } from '@/components/player/SleepTimerSheet';
import type { StreamQuality } from '@radio/types';
// Recordatorios deshabilitados temporalmente - codigo conservado en components/player/ReminderBanner.tsx
// import { ReminderBanner } from '@/components/player/ReminderBanner';
import { NowPlayingInfo } from '@/components/player/NowPlayingInfo';
import { SleepTimerBubble } from '@/components/player/SleepTimerBubble';
import { LiveBadge } from '@/components/LiveBadge';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useBottomTabBarHeight } from 'expo-router/js-tabs';
// import { useNotificationReminder } from '@/hooks/useNotificationReminder'; // deshabilitado
import { useAlarmClock } from '@/hooks/useAlarmClock';
import { AlarmModal } from '@/components/AlarmModal';
import {
  useFavoriteNotify,
  loadFavoriteSongKeys,
  saveFavoriteSongKeys,
} from '@/hooks/useFavoriteNotify';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { CONTENT_MAX_WIDTH } from '@/lib/responsive';
import { incrementPlayerRenders, markStartupStage } from '@/lib/perf';
import { useStationPlayer } from '@/hooks/useStationPlayer';
import { buildPlayStoreUrl } from '@/lib/playStore';

/** Tagged so Play Console attributes the install to a share from the player. */
const PLAY_STORE_SHARE_URL = buildPlayStoreUrl({
  source: 'app',
  medium: 'share',
  campaign: 'player_share',
});
const EMISSION_LOADING_LABEL = 'Cargando la emisión…';

export default function PlayerScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width, height, fontScale } = useWindowDimensions();
  const tabBarHeight = useBottomTabBarHeight();
  const usableWidth = width - insets.left - insets.right;
  const store = useStoreUpdate();
  const [noticeHeight, setNoticeHeight] = useState(0);
  const availableHeight = height - insets.top - tabBarHeight - (store?.showNotice ? noticeHeight : 0);
  const horizontalInsets = { paddingLeft: insets.left, paddingRight: insets.right };
  const compact = availableHeight < 620;
  const sectionGap = compact ? Spacing.sm + Spacing.xs : Spacing.lg;
  const sectionPadding = compact ? Spacing.sm : Spacing.md;
  // Budget space for the header, track details and controls before the track loads.
  const reservedHeight = 60 + 96 * fontScale + 84
    + Spacing.sm + Spacing.md + sectionPadding + 2 * sectionGap;
  const vinylSize = Math.min(
    usableWidth * 0.75,
    288,
    Math.max(112, availableHeight - reservedHeight),
  );
  const dialTopMargin = Math.max(0, Math.floor((availableHeight - reservedHeight - vinylSize) / 2));

  const {
    data, isLoading, error, refresh, song, title, artist, isPreaching, artworkUri, showArtwork, setShowArtwork,
    availableQualities, quality, setQuality, streamUrl, audio, liveUrl, sleepTimer, exactAlarmGranted, offline,
  } = useStationPlayer();
  const { isPlaying, isBuffering, error: audioError, reconnectAttempt, restored, toggle, play, pause } = audio;
  const [checkingMetadata, setCheckingMetadata] = useState(false);
  const checkMetadata = async () => {
    if (checkingMetadata) return;
    setCheckingMetadata(true);
    try { await refresh(); }
    finally { setCheckingMetadata(false); }
  };
  const isLiveBroadcast = !error && data?.live?.is_live === true;
  const presenterArtworkUri = isLiveBroadcast ? data.live.art : null;
  const displayArtist = artist || (isLiveBroadcast ? data.live.streamer_name : null) || '';

  useEffect(() => {
    incrementPlayerRenders();
  });

  const [biblePanel, setBiblePanel] = useState<'unopened' | 'open' | 'closed'>('unopened');
  const [showAlarmMenu, setShowAlarmMenu] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [showSleepMenu, setShowSleepMenu] = useState(false);

  const showBible = biblePanel === 'open';
  const isDialCovered = showBible || showAlarmMenu || showOptions || showSleepMenu;
  const openBible = useCallback(() => setBiblePanel('open'), []);
  const closeBible = useCallback(() => setBiblePanel('closed'), []);

  const { alarms, saveAlarm, updateAlarm, removeAlarm, toggleAlarm } = useAlarmClock();

  const { autoplay, bible } = useLocalSearchParams<{ autoplay?: string; bible?: string }>();
  const autoplayHandledRef = useRef(false);

  useEffect(() => {
    if (bible !== '1') return;
    openBible();
    router.setParams({ bible: undefined });
  }, [bible, openBible, router]);

  // Alarm notification tapped while app was closed: start the stream.
  useEffect(() => {
    if (autoplay !== '1') {
      autoplayHandledRef.current = false;
      return;
    }
    if (!streamUrl || autoplayHandledRef.current) return;
    autoplayHandledRef.current = true;
    void play('alarm');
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

  const { isEnabled: notifyEnabled, enable: enableNotify, disable: disableNotify } =
    useFavoriteNotify(song ?? null, favoriteSongKeys);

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
  const playbackLabel = !offline && isBuffering ? 'Conectando…' : null;
  const isLoadingEmission = isLoading && !data && !offline;
  const facebookLiveUrl = isLoadingEmission ? null : liveUrl;
  const showDial = !facebookLiveUrl && vinylSize >= 48;
  const isFocused = useIsFocused();

  useEffect(() => {
    if (isFocused && streamUrl && !isLoadingEmission && !offline) {
      markStartupStage('player_controls_ready');
    }
  }, [isFocused, isLoadingEmission, offline, streamUrl]);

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
      >
        <View style={styles.header}>
          <PlayerTopBar
            onOpenBible={openBible}
            onOpenOptions={() => setShowOptions(true)}
          />
          {store?.showNotice && (
            <StoreUpdateNotice key={store.update.available} update={store.update} prayer={store.prayer}
              feedback={store.feedback} onDismiss={store.dismiss} onHeightChange={setNoticeHeight} />
          )}
        </View>

        <View style={[
          styles.centerSection,
          { gap: sectionGap, paddingTop: sectionPadding + (facebookLiveUrl ? 0 : dialTopMargin) },
          facebookLiveUrl && styles.videoSection,
        ]}>
          {facebookLiveUrl ? (
            <FacebookLivePlayer liveUrl={facebookLiveUrl} />
          ) : showDial ? (
            <View
              accessible={isLoadingEmission}
              accessibilityRole={isLoadingEmission ? 'progressbar' : undefined}
              accessibilityLabel={isLoadingEmission ? EMISSION_LOADING_LABEL : undefined}
              accessibilityState={isLoadingEmission ? { busy: true } : undefined}
              accessibilityLiveRegion={isLoadingEmission ? 'polite' : undefined}
            >
              <DialVivo
                artworkUri={artworkUri}
                presenterArtworkUri={presenterArtworkUri}
                size={vinylSize}
                isLive={isLiveBroadcast}
                isCovered={isDialCovered}
                visualizerState={isLoadingEmission ? 'connecting' : visualizerState}
                track={!error ? data?.now_playing : undefined}
              />
            </View>
          ) : null}

          {!isLoadingEmission && !facebookLiveUrl && (
            <View style={styles.trackDetails}>
              {(isLiveBroadcast || isPreaching) && (
                <LiveBadge isLive={isLiveBroadcast} isPreaching={isPreaching} />
              )}
              <NowPlayingInfo title={title} artist={displayArtist} isPreaching={isPreaching} compact={compact} />
            </View>
          )}

          {!isLoadingEmission && (
            <View style={styles.controlsSection}>
              <PlayerControls
                isPlaying={isPlaying}
                isBuffering={isConnecting}
                showBufferingArc={!showDial}
                canPlay={Boolean(streamUrl)}
                isFavorite={isFavorite}
                onTogglePlay={toggle}
                onToggleFavorite={toggleFavorite}
                onShare={handleShare}
              />
              {!liveUrl && !hasPlaybackAlert && playbackLabel && (
                <Text accessibilityLiveRegion="polite" style={styles.playbackStatus}>{playbackLabel}</Text>
              )}
              {!offline && <ConnectionBanner
                reconnectAttempt={reconnectAttempt}
                error={audioError}
                restored={restored}
                metadataUnavailable={Boolean(error || (!isLoading && !streamUrl && !liveUrl))}
                checkingMetadata={checkingMetadata}
                onCheckMetadata={() => void checkMetadata()}
                onRetry={() => void play()}
                onCancel={() => void pause()}
              />}
              {sleepTimer.endTime !== null && (
                <SleepTimerBubble
                  endTime={sleepTimer.endTime}
                  totalSeconds={sleepTimer.totalSeconds}
                  onPress={() => setShowSleepMenu(true)}
                  onCancel={sleepTimer.cancel}
                />
              )}
            </View>
          )}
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
        showArtwork={showArtwork}
        onChangeShowArtwork={setShowArtwork}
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

      {biblePanel !== 'unopened' && (
        <BiblePanel isOpen={showBible} onClose={closeBible} />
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

  centerSection: {
    flexGrow: 1,
    alignItems: 'center',
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
  },
  videoSection: { justifyContent: 'center' },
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

import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { Easing, FadeIn, FadeOut } from 'react-native-reanimated';
import { BottomSheetScrollView } from '@gorhom/bottom-sheet';
import { Colors, Spacing, Typography } from '@/constants/theme';
import { Easings } from '@/constants/motion';
import { AppBottomSheet } from '@/components/ui/AppBottomSheet';
import { NotificationsOptions } from '@/components/options/NotificationsOptions';
import { QualityOptions } from '@/components/options/QualityOptions';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { StreamQuality } from '@radio/types';

const QUALITY_LABELS: Record<StreamQuality, string> = {
  '64': 'Baja (ahorra datos)',
  '128': 'Media',
  '320': 'Alta',
};

type OptionsView = 'index' | 'quality' | 'notifications';

const FADE_MS = 180;
const ARTWORK_LABEL = 'Mostrar carátulas';

interface ListeningOptionsSheetProps {
  visible: boolean;
  onClose: () => void;
  notifyEnabled: boolean;
  onToggleCurrent: () => void;
  currentSongTitle?: string;
  exactAlarmGranted?: boolean | null;
  alarmsCount?: number;
  quality: StreamQuality | null;
  availableQualities: StreamQuality[];
  onSelectQuality: (q: StreamQuality) => void;
  showArtwork: boolean | null;
  onChangeShowArtwork: (enabled: boolean) => void;
  onOpenAlarms: () => void;
  onOpenSleepTimer: () => void;
  sleepTimerActive: boolean;
}

function qualityLabel(quality: StreamQuality | null): string {
  return quality ? QUALITY_LABELS[quality] : 'Sin datos';
}

function alarmLabel(count?: number): string {
  if (count === undefined || count === 0) return 'Sin alarmas';
  return count === 1 ? 'Una alarma' : `${count} alarmas`;
}

interface IndexRowProps {
  label: string;
  value: string;
  onPress: () => void;
  isActive?: boolean;
  showDivider?: boolean;
}

function IndexRow({ label, value, onPress, isActive = false, showDivider = true }: IndexRowProps) {
  return (
    <Pressable
      style={({ pressed }) => [styles.row, showDivider && styles.rowDivider, pressed && styles.rowPressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityHint={`Abre ${label.toLowerCase()}`}
    >
      <View style={styles.rowText}>
        <Text style={styles.rowLabel}>{label}</Text>
        <Text style={[styles.rowValue, isActive && styles.rowValueActive]}>{value}</Text>
      </View>
      <Ionicons name="chevron-forward-outline" size={16} color={Colors.textMuted} />
    </Pressable>
  );
}

export function ListeningOptionsSheet({
  visible,
  onClose,
  notifyEnabled,
  onToggleCurrent,
  currentSongTitle,
  exactAlarmGranted,
  alarmsCount,
  quality,
  availableQualities,
  onSelectQuality,
  showArtwork,
  onChangeShowArtwork,
  onOpenAlarms,
  onOpenSleepTimer,
  sleepTimerActive,
}: ListeningOptionsSheetProps) {
  const reduceMotion = useReducedMotion();
  const fadeMs = reduceMotion ? 0 : FADE_MS;
  const [view, setView] = useState<OptionsView>('index');
  const viewRef = useRef(view);
  viewRef.current = view;

  const showQuality = availableQualities.length > 1;

  // Cada apertura de la hoja arranca en el índice.
  useEffect(() => {
    if (visible) setView('index');
  }, [visible]);

  // Android: Atrás vuelve del detalle al índice y, desde el índice, cierra
  // la hoja. Sólo se suscribe mientras la hoja está visible.
  const onBack = useCallback((): boolean => {
    if (viewRef.current !== 'index') {
      setView('index');
      return true;
    }
    onClose();
    return true;
  }, [onClose]);

  useEffect(() => {
    if (!visible) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', onBack);
    return () => subscription.remove();
  }, [visible, onBack]);

  return (
    <AppBottomSheet visible={visible} onClose={onClose} snapPoints={['68%', '86%']}>
      <View style={styles.pages}>
        {view === 'index' ? (
          <Animated.View
            key="index"
            style={[styles.page, { pointerEvents: 'auto' }]}
            entering={FadeIn.duration(fadeMs).easing(Easing.bezier(...Easings.enter))}
            exiting={FadeOut.duration(fadeMs).easing(Easing.bezier(...Easings.exit))}
          >
            <BottomSheetScrollView showsVerticalScrollIndicator={false}>
              {showQuality && (
                <IndexRow
                  label="Calidad del audio"
                  value={qualityLabel(quality)}
                  onPress={() => setView('quality')}
                />
              )}
              <View style={[styles.row, styles.rowDivider]}>
                <View style={styles.rowText} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <Text style={styles.rowLabel}>{ARTWORK_LABEL}</Text>
                </View>
                <Switch
                  style={styles.artworkSwitch}
                  accessibilityLabel={ARTWORK_LABEL}
                  value={showArtwork === true}
                  disabled={showArtwork === null}
                  onValueChange={onChangeShowArtwork}
                  trackColor={{ false: Colors.border, true: Colors.signalFill }}
                  thumbColor={showArtwork ? Colors.text : Colors.textMuted}
                  ios_backgroundColor={Colors.border}
                />
              </View>
              <IndexRow
                label="Notificaciones"
                value={notifyEnabled ? 'Activadas' : 'Desactivadas'}
                isActive={notifyEnabled}
                onPress={() => setView('notifications')}
              />
              <IndexRow
                label="Temporizador de apagado"
                value={sleepTimerActive ? 'Activo' : 'Desactivado'}
                isActive={sleepTimerActive}
                onPress={onOpenSleepTimer}
              />
              <IndexRow
                label="Alarmas de radio"
                value={alarmLabel(alarmsCount)}
                showDivider={false}
                onPress={() => {
                  onClose();
                  onOpenAlarms();
                }}
              />
            </BottomSheetScrollView>
          </Animated.View>
        ) : (
          <Animated.View
            key="detail"
            style={[styles.page, { pointerEvents: 'auto' }]}
            entering={FadeIn.duration(fadeMs).easing(Easing.bezier(...Easings.enter))}
            exiting={FadeOut.duration(fadeMs).easing(Easing.bezier(...Easings.exit))}
          >
            <View style={styles.detail}>
              <TouchableOpacity
                style={styles.backRow}
                activeOpacity={0.8}
                hitSlop={8}
                onPress={() => setView('index')}
                accessibilityLabel="Volver a opciones de escucha"
                accessibilityRole="button"
              >
                <Ionicons name="chevron-back-outline" size={20} color={Colors.signal} />
                <Text style={styles.backText}>Opciones de escucha</Text>
              </TouchableOpacity>
              <BottomSheetScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
                {view === 'quality' ? (
                  <QualityOptions
                    currentQuality={quality}
                    availableQualities={availableQualities}
                    onSelect={onSelectQuality}
                  />
                ) : (
                  <NotificationsOptions
                    notifyEnabled={notifyEnabled}
                    onToggleCurrent={onToggleCurrent}
                    currentSongTitle={currentSongTitle}
                    exactAlarmGranted={exactAlarmGranted}
                  />
                )}
              </BottomSheetScrollView>
            </View>
          </Animated.View>
        )}
      </View>
    </AppBottomSheet>
  );
}

const styles = StyleSheet.create({
  pages: {
    flex: 1,
  },
  page: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.md,
    minHeight: 48,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.borderGlass,
  },
  rowPressed: {
    backgroundColor: Colors.surfaceDim,
  },
  rowText: {
    flex: 1,
    marginRight: Spacing.md,
  },
  rowLabel: {
    ...Typography.bodyStrong,
    color: Colors.text,
  },
  rowValue: {
    ...Typography.caption,
    color: Colors.textMuted,
    marginTop: 2,
  },
  rowValueActive: {
    color: Colors.signalLight,
  },
  artworkSwitch: {
    minWidth: 48,
    minHeight: 48,
  },
  detail: {
    flex: 1,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.sm,
    minHeight: 48,
  },
  backText: {
    ...Typography.bodyStrong,
    color: Colors.text,
    marginLeft: Spacing.xs,
  },
  scroll: {
    flex: 1,
  },
});

import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { PressScale } from '@/components/ui/PressScale';
import { Colors, Radii, Spacing, Typography } from '@/constants/theme';
import { useStationPlayer } from '@/hooks/useStationPlayer';
import { CONTENT_MAX_WIDTH } from '@/lib/responsive';
import { click } from '@/lib/haptics';
import stationArtwork from '@/assets/icon.png';

interface MiniPlayerProps {
  onOpen: () => void;
}

export function MiniPlayer({ onOpen }: MiniPlayerProps) {
  const { song, title, artist, artworkUri, streamUrl, isLoading, audio, liveUrl, offline } = useStationPlayer();
  const { isBuffering, isPlaying, reconnectAttempt, error, toggle } = audio;
  const busy = isLoading || isBuffering || reconnectAttempt > 0;
  const actionColor = streamUrl ? Colors.textOnSignal : Colors.textMuted;
  const label = busy ? 'Cancelar conexión' : isPlaying ? 'Pausar emisión' : error ? 'Reintentar emisión' : 'Reproducir emisión';
  const status = offline ? 'Sin conexión'
    : liveUrl
    ? 'Video en vivo'
    : reconnectAttempt > 0
      ? 'Reconectando…'
      : busy
        ? 'Conectando…'
        : error
          ? 'Señal no disponible'
          : !streamUrl
            ? 'Sin datos de la emisora'
            : isPlaying
              ? artist || 'Escuchando en vivo'
              : 'En pausa';

  return (
    <View style={styles.container}>
      <View style={styles.row}>
        <PressScale
          onPress={onOpen}
          style={styles.details}
          intensity={0.01}
          accessibilityLabel={`Abrir reproductor. ${song ? title : 'La Voz de la Verdad'}. ${status}`}
        >
          <Image
            source={artworkUri || stationArtwork}
            placeholder={stationArtwork}
            placeholderContentFit="cover"
            style={styles.artwork}
            contentFit="cover"
            recyclingKey={artworkUri ?? 'station'}
            accessible={false}
          />
          <View style={styles.metadata}>
            <Text numberOfLines={1} style={styles.title}>{song ? title : 'La Voz de la Verdad'}</Text>
            <Text numberOfLines={1} style={styles.status}>{status}</Text>
          </View>
        </PressScale>
        {!liveUrl && (
          <PressScale
            style={[styles.action, !streamUrl && styles.disabled]}
            intensity={0.03}
            accessibilityLabel={isLoading ? 'Conectando con la emisora' : label}
            accessibilityState={{ busy, disabled: !streamUrl }}
            disabled={!streamUrl}
            onPress={() => {
              click();
              void toggle();
            }}
          >
            {busy
              ? <ActivityIndicator size="small" color={actionColor} />
              : <Ionicons name={isPlaying ? 'pause' : 'play'} size={20} color={actionColor} />}
          </PressScale>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.inkSoft,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.borderStrong,
  },
  row: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
  },
  details: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  artwork: { width: 40, height: 40, borderRadius: Radii.xs, backgroundColor: Colors.inkElevated },
  metadata: { flex: 1, paddingVertical: Spacing.xs },
  title: { ...Typography.sectionTitle, color: Colors.text },
  status: { ...Typography.caption, color: Colors.textMuted },
  action: {
    width: 48,
    height: 48,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.signalFill,
  },
  disabled: { backgroundColor: Colors.signalMuted },
});

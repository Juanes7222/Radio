import { StyleSheet, Text, View } from 'react-native';
import { Colors, Radii, Spacing, Typography } from '@/constants/theme';

export function LiveBadge({ isLive, isPreaching }: { isLive: boolean; isPreaching: boolean }) {
  return (
    <View style={styles.row}>
      {isLive && (
        <View style={styles.badge}>
          <View style={styles.dot} importantForAccessibility="no" />
          <Text style={styles.label} accessibilityLiveRegion="polite">En vivo</Text>
        </View>
      )}
      {isPreaching && <Text style={styles.detail}>Prédica</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    maxWidth: '100%',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs + 2,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: Radii.full,
    backgroundColor: Colors.inkSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.signalGlow,
    maxWidth: '100%',
  },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: Colors.signalLight },
  label: { ...Typography.captionStrong, color: Colors.signalLight, flexShrink: 1 },
  detail: { ...Typography.caption, color: Colors.textMuted, flexShrink: 1 },
});

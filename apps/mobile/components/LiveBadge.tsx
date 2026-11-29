import { StyleSheet, Text, View } from 'react-native';
import { Colors, Spacing, Typography } from '@/constants/theme';

export function LiveBadge({ isPreaching }: { isPreaching: boolean }) {
  return (
    <View style={styles.row}>
      <View style={styles.dot} importantForAccessibility="no" />
      <Text style={styles.label}>Al aire</Text>
      {isPreaching && <Text style={styles.detail}>· Prédica</Text>}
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
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.tally },
  label: { ...Typography.captionStrong, color: Colors.textBright, flexShrink: 1 },
  detail: { ...Typography.caption, color: Colors.textMuted, flexShrink: 1 },
});

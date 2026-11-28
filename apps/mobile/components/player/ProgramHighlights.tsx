import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ScheduleItem } from '@radio/types';
import { Colors, Radii, Spacing, Typography } from '@/constants/theme';
import { formatScheduleTime } from '@/lib/time';

interface ProgramHighlightsProps {
  current?: ScheduleItem;
  next?: ScheduleItem;
  onOpen: (program: ScheduleItem) => void;
}

export function ProgramHighlights({ current, next, onOpen }: ProgramHighlightsProps) {
  if (!current && !next) return null;

  return (
    <View style={styles.panel}>
      {([{ label: 'En emisión ahora', program: current }, { label: 'Próximo programa', program: next }])
        .map(({ label, program }) => program && (
          <Pressable
            key={label}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            onPress={() => onOpen(program)}
            accessibilityRole="button"
          >
            <View style={styles.info}>
              <Text style={styles.label}>
                {label}{program === next ? ` · ${formatScheduleTime(program.start_timestamp)}` : ''}
              </Text>
              <Text style={styles.title} numberOfLines={2}>{program.title}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} accessible={false} />
          </Pressable>
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    width: '100%',
    backgroundColor: Colors.surfaceGlass,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderStrong,
    borderRadius: Radii.md,
    overflow: 'hidden',
  },
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  pressed: { backgroundColor: Colors.surface },
  info: { flex: 1 },
  label: { ...Typography.caption, color: Colors.signalLight },
  title: { ...Typography.bodyStrong, color: Colors.text },
});

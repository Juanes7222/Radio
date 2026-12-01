import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StationAction } from '@/components/station/StationAction';
import { Colors, Fonts, Radii, Spacing, Typography } from '@/constants/theme';
import { tick } from '@/lib/haptics';

interface PrayerScaffoldProps {
  title: string;
  onBack: () => void;
  trailing?: ReactNode;
  children: ReactNode;
}

export function PrayerScaffold({ title, onBack, trailing, children }: PrayerScaffoldProps) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.screen, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <View style={styles.bar}>
        <View style={[prayerLayout.column, styles.barContent]}>
          <StationAction
            style={prayerLayout.iconAction}
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="Volver"
          >
            <Ionicons name="arrow-back" size={22} color={Colors.text} aria-hidden />
          </StationAction>
          <Text style={styles.barTitle}>{title}</Text>
          {trailing}
        </View>
      </View>
      {children}
    </View>
  );
}

type PrayerIconName = keyof typeof Ionicons.glyphMap;

interface PrayerActionProps {
  label: string;
  onPress: () => void;
  icon?: PrayerIconName;
  primary?: boolean;
  busy?: boolean;
  disabled?: boolean;
}

export function PrayerAction({ label, onPress, icon, primary, busy, disabled }: PrayerActionProps) {
  const inactive = busy || disabled;
  const color = primary ? Colors.textOnSignal : Colors.signalLight;

  return (
    <StationAction
      style={[styles.action, primary ? styles.primary : styles.secondary, inactive && styles.inactive]}
      darkFocus={primary}
      onPress={() => { tick(); onPress(); }}
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: inactive }}
      disabled={inactive}
    >
      {icon && <Ionicons name={icon} size={20} color={color} aria-hidden />}
      <Text style={[styles.actionLabel, { color }]}>{label}</Text>
    </StationAction>
  );
}

export function PrayerNotice({ title, message, icon, action }: {
  title: string;
  message?: string;
  icon: PrayerIconName;
  action?: ReactNode;
}) {
  return (
    <View style={styles.notice}>
      <Ionicons name={icon} size={28} color={Colors.signalLight} aria-hidden />
      <Text style={prayerLayout.title} accessibilityRole="header" accessibilityLiveRegion="polite">{title}</Text>
      {message && <Text style={prayerLayout.body}>{message}</Text>}
      {action}
    </View>
  );
}

export const prayerLayout = StyleSheet.create({
  column: {
    width: '100%',
    maxWidth: 588,
    alignSelf: 'center',
    paddingHorizontal: Spacing.lg,
  },
  title: {
    fontFamily: Fonts.displayBold,
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.8,
    color: Colors.text,
  },
  body: { ...Typography.body, color: Colors.textMuted },
  iconAction: { width: 48, height: 48, borderRadius: Radii.sm, alignItems: 'center', justifyContent: 'center' },
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.ink },
  bar: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: Colors.borderGlass },
  barContent: { minHeight: 56, flexDirection: 'row', gap: Spacing.xs, alignItems: 'center', paddingHorizontal: Spacing.md },
  barTitle: { ...Typography.bodyStrong, flex: 1, color: Colors.text },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: Radii.md,
    gap: Spacing.sm,
  },
  primary: { backgroundColor: Colors.signalLight },
  secondary: { borderWidth: 1, borderColor: Colors.border },
  inactive: { opacity: 0.72 },
  actionLabel: { ...Typography.bodyStrong, flexShrink: 1, textAlign: 'center' },
  notice: { paddingVertical: Spacing.xl, gap: Spacing.md },
});

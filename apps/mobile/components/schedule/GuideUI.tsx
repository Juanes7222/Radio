import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type AccessibilityState, type StyleProp, type ViewStyle } from 'react-native';
import { Colors, Fonts, Spacing, Typography } from '@/constants/theme';
import { normalizeTitle } from '@/lib/formatMedia';
import { tick } from '@/lib/haptics';
import type { GuideProgram } from '@/lib/scheduleGuide';
import { GuideIcon, type GuideIconName } from './GuideIcon';

export { GuideIcon } from './GuideIcon';

export function GuideButton({ label, onPress, children, style, role = 'button', state, disabled }: {
  label: string;
  onPress: () => void;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  role?: 'button' | 'tab';
  state?: AccessibilityState;
  disabled?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole={role}
      accessibilityState={state}
      disabled={disabled}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPress={() => { tick(); onPress(); }}
      style={({ pressed }) => [guideStyles.target, style, pressed && guideStyles.pressed, focused && styles.focus]}
    >
      {children}
    </Pressable>
  );
}

const programMarks = new Map<string, GuideIconName>([
  ['hablemos de familia', 'family'],
  ['himno nacional', 'flag'],
  ['lectura biblica', 'reading'],
  ['noticias de israel', 'news'],
  ['para ti mujer - maria miranda', 'conversation'],
  ['predicas convencion', 'preaching'],
  ['tu historia preferida', 'story'],
  ['un mensaje a la conciencia', 'reflection'],
]);

const categoryMarks: Partial<Record<string, GuideIconName>> = {
  music: 'music', mic: 'mic', book: 'preaching', flag: 'flag',
  heart: 'heart', news: 'news', sparkles: 'star', user: 'person',
  star: 'star', message: 'conversation',
};

export function ProgramMark({ program, large = false }: { program: GuideProgram; large?: boolean }) {
  const icon = program.type === 'streamer' ? 'broadcast'
    : programMarks.get(normalizeTitle(program.sourceTitle)) ?? categoryMarks[program.category?.icon ?? ''];
  const initials = program.title.match(/\p{L}+/gu)?.slice(0, 2).map((word) => word[0].toUpperCase()).join('');
  return (
    <View
      style={[styles.mark, large && styles.largeMark]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {icon
        ? <GuideIcon name={icon} color={Colors.textSoft} size={large ? 34 : 26} />
        : <Text allowFontScaling={false} style={styles.markInitials}>{initials}</Text>}
    </View>
  );
}

export function GuideEmpty({ title, message, action, onAction }: {
  title: string;
  message: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.empty}>
      <Text accessibilityRole="header" style={guideStyles.heading}>{title}</Text>
      <Text style={guideStyles.copy}>{message}</Text>
      {action && onAction && (
        <GuideButton label={action} onPress={onAction} style={guideStyles.textAction}>
          <Text style={guideStyles.actionText}>{action}</Text>
        </GuideButton>
      )}
    </View>
  );
}

export const guideStyles = StyleSheet.create({
  target: { minWidth: 48, minHeight: 48, justifyContent: 'center' },
  pressed: { opacity: 0.72 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  grow: { flex: 1, minWidth: 0 },
  display: { fontFamily: Fonts.bodyBold, fontSize: 30, lineHeight: 36, letterSpacing: -0.8, color: Colors.text },
  heading: { ...Typography.screenTitle, color: Colors.text },
  title: { ...Typography.bodyStrong, color: Colors.text },
  copy: { ...Typography.body, color: Colors.textMuted },
  caption: { ...Typography.caption, color: Colors.textMuted },
  time: { fontFamily: Fonts.bodyMedium, fontSize: 15, lineHeight: 20, fontVariant: ['tabular-nums'], color: Colors.textSoft },
  actionText: { ...Typography.bodyStrong, color: Colors.signalLight, flexShrink: 1 },
  textAction: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.borderGlass },
});

const styles = StyleSheet.create({
  focus: { outlineColor: Colors.signalLight, outlineStyle: 'solid', outlineWidth: 2, outlineOffset: -2 },
  empty: { gap: Spacing.xs, paddingVertical: Spacing.lg },
  mark: { width: 48, height: 48, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.inkElevated },
  largeMark: { width: 64, height: 64 },
  markInitials: { fontFamily: Fonts.bodySemi, fontSize: 19, color: Colors.textSoft },
});

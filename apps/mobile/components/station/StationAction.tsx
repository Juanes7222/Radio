import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import type { PressableProps, StyleProp, ViewStyle } from 'react-native';
import { Colors } from '@/constants/theme';

interface StationActionProps extends Omit<PressableProps, 'style' | 'onFocus' | 'onBlur'> {
  style: StyleProp<ViewStyle>;
  darkFocus?: boolean;
}

export function StationAction({ style, darkFocus, ...props }: StationActionProps) {
  const [focused, setFocused] = useState(false);

  return (
    <Pressable
      {...props}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => [
        style,
        pressed && styles.pressed,
        focused && styles.focused,
        focused && darkFocus && styles.focusedOnLight,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.76 },
  focused: { outlineColor: Colors.signalLight, outlineWidth: 2, outlineStyle: 'solid', outlineOffset: -2 },
  focusedOnLight: { outlineColor: Colors.ink },
});

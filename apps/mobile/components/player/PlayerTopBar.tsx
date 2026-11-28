import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';
import { CONTENT_MAX_WIDTH } from '@/lib/responsive';
import logo from '@assets/img/LOGO_COMPLETO_SINFONDO2-opt.png';

interface PlayerTopBarProps {
  onOpenBible: () => void;
  onOpenOptions: () => void;
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    gap: Spacing.sm,
  },
  logo: {
    width: 132,
    maxWidth: '100%',
    aspectRatio: 168 / 72,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    maxWidth: '100%',
    gap: Spacing.sm,
    marginStart: 'auto',
  },
  bibleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: Spacing.sm,
    gap: Spacing.xs,
    flexShrink: 1,
  },
  bibleText: {
    fontFamily: Fonts.bodySemi,
    fontSize: 14,
    lineHeight: 19,
    color: Colors.signalLight,
    flexShrink: 1,
  },
  iconButton: {
    minWidth: 48,
    minHeight: 48,
    borderRadius: Radii.full,
    backgroundColor: Colors.surfaceGlass,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.borderGlass,
  },
});

export function PlayerTopBar({ onOpenBible, onOpenOptions }: PlayerTopBarProps) {
  return (
    <View style={styles.topBar}>
      <Image source={logo} style={styles.logo} resizeMode="contain" accessibilityLabel="La Voz de la Verdad" />
      <View style={styles.actions}>
        <TouchableOpacity onPress={onOpenBible} style={styles.bibleButton} accessibilityRole="button">
          <Ionicons name="book-outline" size={18} color={Colors.signalLight} accessible={false} />
          <Text style={styles.bibleText}>Biblia</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={onOpenOptions}
          style={styles.iconButton}
          activeOpacity={0.7}
          accessibilityLabel="Opciones de escucha"
          accessibilityRole="button"
          accessibilityHint="Notificaciones, temporizador, calidad y alarmas"
        >
          <Ionicons name="options-outline" size={20} color={Colors.textMuted} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

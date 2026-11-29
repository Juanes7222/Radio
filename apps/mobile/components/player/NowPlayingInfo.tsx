import { memo, useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { Colors, Fonts, Radii, Spacing, Typography } from '@/constants/theme';
import { Motion } from '@/constants/motion';
import { useReducedMotion } from '@/hooks/useReducedMotion';

interface NowPlayingInfoProps {
  title: string;
  artist: string;
  isPreaching: boolean;
}

/**
 * The live badge dot breathes like the tab-bar LiveDot. "Prédica · En vivo" is
 * the app explaining why the stream behaves differently, so the dot carrying a
 * pulse is what makes the badge read as live rather than as a static label.
 */
function PreachingDot() {
  const reduceMotion = useReducedMotion();
  const halo = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      halo.value = 0;
      return;
    }
    halo.value = withRepeat(
      withTiming(1, { duration: Motion.haloPulseMs, easing: Easing.out(Easing.ease) }),
      -1,
      false
    );
  }, [halo, reduceMotion]);

  const haloStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + halo.value * 0.9 }],
    opacity: 0.6 * (1 - halo.value),
  }));

  return (
    <View style={styles.preachingDotWrap} accessible={false} importantForAccessibility="no-hide-descendants">
      {!reduceMotion && <Animated.View style={[styles.preachingHalo, haloStyle]} />}
      <View style={styles.preachingDot} />
    </View>
  );
}

function NowPlayingInfoImpl({ title, artist, isPreaching }: NowPlayingInfoProps) {
  const accessibilityLabel = [isPreaching ? 'Prédica en vivo' : 'Sonando ahora', title, artist]
    .filter(Boolean)
    .join(', ');

  return (
    <View style={styles.songInfo} accessible accessibilityRole="text" accessibilityLabel={accessibilityLabel} accessibilityLiveRegion="polite">
      {isPreaching && (
        <View style={styles.preachingBadge}>
          <PreachingDot />
          <Text style={styles.preachingBadgeText}>Prédica</Text>
        </View>
      )}
      <Text style={styles.songTitle}>{title}</Text>
      {artist ? <Text style={styles.artistName}>{artist}</Text> : null}
    </View>
  );
}

export const NowPlayingInfo = memo(NowPlayingInfoImpl);

const styles = StyleSheet.create({
  songInfo: {
    alignItems: 'center',
    gap: Spacing.xs,
    width: '100%',
    paddingHorizontal: Spacing.sm,
  },
  songTitle: {
    ...Typography.songTitle,
    color: Colors.text,
    textAlign: 'center',
    maxWidth: '100%',
  },
  artistName: {
    ...Typography.artistName,
    color: Colors.textMuted,
    textAlign: 'center',
    maxWidth: '100%',
  },
  preachingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.signalMuted,
    borderWidth: 1,
    borderColor: Colors.signalGlow,
    borderRadius: Radii.full,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 4,
  },
  preachingDotWrap: {
    width: 6,
    height: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  preachingHalo: {
    position: 'absolute',
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.signal,
  },
  preachingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.signal,
  },
  preachingBadgeText: {
    fontFamily: Fonts.bodySemi,
    fontSize: 13,
    lineHeight: 18,
    color: Colors.signal,
    flexShrink: 1,
  },
});

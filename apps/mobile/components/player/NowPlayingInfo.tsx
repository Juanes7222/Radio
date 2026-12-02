import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeIn } from 'react-native-reanimated';
import { Durations, Easings } from '@/constants/motion';
import { Colors, Fonts, Spacing, Typography } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';

const trackEntrance = FadeIn.duration(Durations.fast)
  .easing(Easing.bezier(...Easings.enter))
  .withInitialValues({ opacity: 0.65 });

interface NowPlayingInfoProps {
  title: string;
  artist: string;
  isPreaching: boolean;
  compact: boolean;
}

function NowPlayingInfoImpl({ title, artist, isPreaching, compact }: NowPlayingInfoProps) {
  const reduceMotion = useReducedMotion();
  const accessibilityLabel = [isPreaching ? 'Prédica en emisión' : 'Sonando ahora', title, artist]
    .filter(Boolean)
    .join(', ');

  return (
    <View
      style={styles.container}
      accessible
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel}
      accessibilityLiveRegion="polite"
    >
      <Animated.View
        key={JSON.stringify([title, artist])}
        entering={reduceMotion ? undefined : trackEntrance}
        style={styles.songInfo}
      >
        <Text style={[styles.songTitle, !compact && styles.largeTitle]} textBreakStrategy="balanced">{title}</Text>
        {artist ? <Text style={styles.artistName} textBreakStrategy="balanced">{artist}</Text> : null}
      </Animated.View>
    </View>
  );
}

export const NowPlayingInfo = memo(NowPlayingInfoImpl);

const styles = StyleSheet.create({
  container: { width: '100%' },
  songInfo: {
    alignItems: 'center',
    gap: Spacing.xs,
    width: '100%',
    paddingHorizontal: Spacing.xs,
  },
  songTitle: {
    ...Typography.songTitle,
    fontFamily: Fonts.displaySemi,
    color: Colors.text,
    textAlign: 'center',
    maxWidth: '100%',
  },
  largeTitle: { fontSize: 30, lineHeight: 37 },
  artistName: {
    ...Typography.artistName,
    color: Colors.textMuted,
    textAlign: 'center',
    maxWidth: '100%',
  },
});

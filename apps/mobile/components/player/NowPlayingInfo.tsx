import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Colors, Fonts, Spacing, Typography } from '@/constants/theme';

interface NowPlayingInfoProps {
  title: string;
  artist: string;
  isPreaching: boolean;
  compact: boolean;
}

function NowPlayingInfoImpl({ title, artist, isPreaching, compact }: NowPlayingInfoProps) {
  const accessibilityLabel = [isPreaching ? 'Prédica en emisión' : 'Sonando ahora', title, artist]
    .filter(Boolean)
    .join(', ');

  return (
    <View
      style={styles.songInfo}
      accessible
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel}
      accessibilityLiveRegion="polite"
    >
      <Text style={[styles.songTitle, !compact && styles.largeTitle]} textBreakStrategy="balanced">{title}</Text>
      {artist ? <Text style={styles.artistName} textBreakStrategy="balanced">{artist}</Text> : null}
    </View>
  );
}

export const NowPlayingInfo = memo(NowPlayingInfoImpl);

const styles = StyleSheet.create({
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

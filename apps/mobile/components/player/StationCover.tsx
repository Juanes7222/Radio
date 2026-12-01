import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { Colors } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';

interface StationCoverProps {
  artworkUri?: string | null;
  presenterArtworkUri?: string | null;
  size: number;
}

const PANE = 'M50 15 C61 25 66 37 50 46 C34 37 39 25 50 15Z';
const PANE_ANGLES = [0, 90, 180, 270] as const;

function StainedGlassLabel() {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id="labelSurface" x1="12%" y1="0%" x2="86%" y2="100%">
          <Stop offset="0" stopColor={Colors.artworkHighlight} />
          <Stop offset="1" stopColor={Colors.ink} />
        </LinearGradient>
        <LinearGradient id="glassPane" x1="0%" y1="0%" x2="94%" y2="100%">
          <Stop offset="0" stopColor={Colors.signalLight} stopOpacity={0.8} />
          <Stop offset="1" stopColor={Colors.artworkHighlight} />
        </LinearGradient>
      </Defs>
      <Rect width={100} height={100} fill="url(#labelSurface)" />
      <Circle cx={50} cy={50} r={41} fill="none" stroke={Colors.borderStrong} strokeWidth={0.6} />
      <Circle cx={50} cy={50} r={38} fill="none" stroke={Colors.signalGlow} strokeWidth={0.4} />
      {PANE_ANGLES.map((angle) => (
        <Path
          key={angle}
          d={PANE}
          transform={`rotate(${angle} 50 50)`}
          fill="url(#glassPane)"
          stroke={Colors.signalLight}
          strokeOpacity={0.46}
          strokeWidth={0.6}
        />
      ))}
      <Path d="M50 44 Q51 49 56 50 Q51 51 50 56 Q49 51 44 50 Q49 49 50 44Z" fill={Colors.textSoft} />
    </Svg>
  );
}

export function StationCover({ artworkUri, presenterArtworkUri, size }: StationCoverProps) {
  const reduceMotion = useReducedMotion();
  const [failedArtwork, setFailedArtwork] = useState<string[]>([]);
  const source = [presenterArtworkUri, artworkUri].find((uri) => uri && !failedArtwork.includes(uri));

  return (
    <View
      style={[styles.cover, { width: size, height: size, borderRadius: size / 2 }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <StainedGlassLabel />
      {source && (
        <Image
          source={{ uri: source }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
          recyclingKey={source}
          transition={reduceMotion ? 0 : 180}
          onError={() => setFailedArtwork((failed) => [...failed, source])}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  cover: {
    backgroundColor: Colors.inkSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderStrong,
    overflow: 'hidden',
  },
});

import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Colors } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { AudioVisualizer, type AudioVisualizerState } from './AudioVisualizer';

interface StationCoverProps {
  artworkUri?: string | null;
  presenterArtworkUri?: string | null;
  size: number;
  visualizerState: AudioVisualizerState;
}

function LabelSurface() {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id="labelSurface" x1="12%" y1="0%" x2="86%" y2="100%">
          <Stop offset="0" stopColor={Colors.artworkHighlight} />
          <Stop offset="1" stopColor={Colors.ink} />
        </LinearGradient>
      </Defs>
      <Rect width={100} height={100} fill="url(#labelSurface)" />
      <Circle cx={50} cy={50} r={41} fill="none" stroke={Colors.borderStrong} strokeWidth={0.6} />
      <Circle cx={50} cy={50} r={38} fill="none" stroke={Colors.signalGlow} strokeWidth={0.4} />
    </Svg>
  );
}

export function StationCover({ artworkUri, presenterArtworkUri, size, visualizerState }: StationCoverProps) {
  const reduceMotion = useReducedMotion();
  const [failedArtwork, setFailedArtwork] = useState<string[]>([]);
  const source = [presenterArtworkUri, artworkUri].find((uri) => uri && !failedArtwork.includes(uri));

  return (
    <View
      style={[styles.cover, { width: size, height: size, borderRadius: size / 2 }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <LabelSurface />
      <AudioVisualizer size={size} state={source ? 'inactive' : visualizerState} />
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

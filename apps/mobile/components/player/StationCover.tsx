import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Colors } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import stationMark from '@assets/img/LOGO_UNICO_SINFONDO.png';

interface StationCoverProps {
  artworkUri?: string | null;
  presenterArtworkUri?: string | null;
  size: number;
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
      <LinearGradient
        colors={[Colors.artworkHighlight, Colors.inkSoft, Colors.ink]}
        start={{ x: 0.14, y: 0 }}
        end={{ x: 0.86, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <Image source={stationMark} style={styles.stationMark} contentFit="contain" />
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
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.inkSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderStrong,
    overflow: 'hidden',
  },
  stationMark: {
    width: '52%',
    height: '52%',
  },
});

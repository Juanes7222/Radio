import { useCallback, useState } from 'react';
import { AppState, StyleSheet, View, type AppStateStatus } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import type { NowPlaying } from '@radio/types';
import { Motion } from '@/constants/motion';
import { Colors } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { getTrackProgress } from '@/lib/trackProgress';
import { StationCover } from './StationCover';

interface DialVivoProps {
  size: number;
  artworkUri?: string | null;
  presenterArtworkUri?: string | null;
  isSpinning?: boolean;
  track?: Pick<NowPlaying, 'played_at' | 'duration'>;
}

interface VinylProgressProps {
  size: number;
  playedAt?: number;
  duration?: number;
}

const RING_STROKE = 3;
const GROOVE_RADII = Array.from({ length: 14 }, (_, index) => 0.54 + index * 0.03);

function VinylProgress({ size, playedAt, duration }: VinylProgressProps) {
  const [progress, setProgress] = useState<number | null>(null);

  useFocusEffect(useCallback(() => {
    if (!playedAt || !duration || getTrackProgress(playedAt, duration, playedAt) === null) return;

    let interval: ReturnType<typeof setInterval> | undefined;
    const stopClock = () => {
      clearInterval(interval);
      interval = undefined;
    };
    const update = () => {
      // AzuraCast caches elapsed. The start timestamp tracks the station's clock.
      const now = Date.now() / 1000;
      setProgress(getTrackProgress(playedAt, duration, now));
      if (now >= playedAt + duration) stopClock();
    };
    const updateClock = (state: AppStateStatus) => {
      stopClock();
      if (state === 'active') {
        interval = setInterval(update, 1000);
        update();
      }
    };

    updateClock(AppState.currentState);
    const subscription = AppState.addEventListener('change', updateClock);
    return () => {
      stopClock();
      subscription.remove();
    };
  }, [playedAt, duration]));

  const center = size / 2;
  const radius = center - RING_STROKE / 2;
  const circumference = 2 * Math.PI * radius;

  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      accessible={progress !== null}
      accessibilityRole={progress === null ? undefined : 'progressbar'}
      accessibilityLabel={progress === null ? undefined : 'Avance estimado al aire'}
      accessibilityValue={progress === null ? undefined : { min: 0, max: 100, now: Math.floor(progress * 100) }}
    >
      <Svg width={size} height={size} accessible={false} importantForAccessibility="no-hide-descendants">
        <Circle cx={center} cy={center} r={radius} fill="none" stroke={Colors.borderGlass} strokeWidth={RING_STROKE} />
        {progress !== null && progress > 0 && (
          <Circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={Colors.signalLight}
            strokeWidth={RING_STROKE}
            strokeLinecap="round"
            strokeDasharray={[progress * circumference, circumference]}
            transform={`rotate(-90 ${center} ${center})`}
          />
        )}
      </Svg>
    </View>
  );
}

export function DialVivo({ size, artworkUri, presenterArtworkUri, isSpinning, track }: DialVivoProps) {
  const reduceMotion = useReducedMotion();
  const rotation = useSharedValue(0);
  const rotationStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.value}deg` }] }));

  useFocusEffect(useCallback(() => {
    if (!isSpinning || reduceMotion) return;

    const updateRotation = (state: AppStateStatus) => {
      if (state === 'active') {
        const start = rotation.get() % 360;
        rotation.set(start);
        rotation.set(withRepeat(withTiming(start + 360, {
          duration: Motion.vinylRotationMs,
          easing: Easing.linear,
        }), -1, false));
      } else {
        cancelAnimation(rotation);
      }
    };

    updateRotation(AppState.currentState);
    const subscription = AppState.addEventListener('change', updateRotation);
    return () => {
      cancelAnimation(rotation);
      subscription.remove();
    };
  }, [isSpinning, reduceMotion, rotation]));

  const rimGap = Math.max(5, size * 0.045);
  const discSize = size - rimGap * 2;
  const radius = discSize / 2;

  return (
    <View style={[styles.center, { width: size, height: size }]}>
      <VinylProgress
        key={`${track?.played_at}-${track?.duration}`}
        size={size}
        playedAt={track?.played_at}
        duration={track?.duration}
      />
      <Animated.View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.center, { width: discSize, height: discSize }, rotationStyle]}
      >
        <Svg width={discSize} height={discSize} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="vinylFinish" x1="12%" y1="8%" x2="85%" y2="94%">
              <Stop offset="0%" stopColor={Colors.artworkHighlight} />
              <Stop offset="45%" stopColor={Colors.ink} />
              <Stop offset="76%" stopColor={Colors.inkSoft} />
              <Stop offset="100%" stopColor={Colors.ink} />
            </LinearGradient>
          </Defs>
          <Circle cx={radius} cy={radius} r={radius - 0.5} fill="url(#vinylFinish)" stroke={Colors.borderStrong} />
          {GROOVE_RADII.map((groove, index) => (
            <Circle
              key={groove}
              cx={radius}
              cy={radius}
              r={radius * groove}
              fill="none"
              stroke={index % 4 === 0 ? Colors.borderStrong : Colors.borderGlass}
              strokeWidth={StyleSheet.hairlineWidth}
            />
          ))}
        </Svg>
        <StationCover
          key={JSON.stringify([artworkUri, presenterArtworkUri])}
          artworkUri={artworkUri}
          presenterArtworkUri={presenterArtworkUri}
          size={discSize * 0.48}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
});

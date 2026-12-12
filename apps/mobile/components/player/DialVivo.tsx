import { useCallback, useState } from 'react';
import { AppState, StyleSheet, View, type AppStateStatus } from 'react-native';
import { useFocusEffect, useIsFocused } from 'expo-router';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import type { NowPlaying } from '@radio/types';
import { Motion } from '@/constants/motion';
import { Colors } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { getTrackProgress } from '@/lib/trackProgress';
import type { AudioVisualizerState } from './AudioVisualizer';
import { StationCover } from './StationCover';
import { TuningSweep } from './TuningSweep';

interface DialVivoProps {
  size: number;
  artworkUri?: string | null;
  presenterArtworkUri?: string | null;
  isLive?: boolean;
  isCovered: boolean;
  visualizerState: AudioVisualizerState;
  track?: Pick<NowPlaying, 'played_at' | 'duration'>;
}

interface VinylProgressProps {
  size: number;
  isCovered: boolean;
  playedAt?: number;
  duration?: number;
}

const RING_STROKE = 3;
const GROOVE_RADII = Array.from({ length: 9 }, (_, index) => 0.73 + index * 0.028);

const BROADCAST_WAVES = [
  { path: 'M53 48 A63 63 0 0 0 53 132 M147 48 A63 63 0 0 1 147 132', width: 1.5, opacity: 0.88 },
  { path: 'M43 41 A75 75 0 0 0 43 139 M157 41 A75 75 0 0 1 157 139', width: 1.05, opacity: 0.58 },
  { path: 'M33 36 A86 86 0 0 0 33 144 M167 36 A86 86 0 0 1 167 144', width: 0.75, opacity: 0.36 },
] as const;

function DialLighting({ width, height, isSignalActive }: {
  width: number;
  height: number;
  isSignalActive: boolean;
}) {
  return (
    <Svg width={width} height={height} viewBox="0 0 200 180">
      <Defs>
        <RadialGradient id="dialBacklight" cx="50%" cy="45%" rx="50%" ry="45%">
          <Stop offset="0" stopColor={Colors.artworkHighlight} />
          <Stop offset="0.45" stopColor={Colors.artworkHighlight} stopOpacity={0.87} />
          <Stop offset="1" stopColor={Colors.artworkHighlight} stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id="dialReflection" cx="52%" cy="46%" rx="47%" ry="34%">
          <Stop offset="0" stopColor={Colors.signal} stopOpacity={isSignalActive ? 0.36 : 0.23} />
          <Stop offset="0.59" stopColor={Colors.signal} stopOpacity={isSignalActive ? 0.19 : 0.10} />
          <Stop offset="1" stopColor={Colors.signal} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width={200} height={180} fill="url(#dialBacklight)" />
      <Rect width={200} height={180} fill="url(#dialReflection)" />
    </Svg>
  );
}

function VinylProgress({ size, isCovered, playedAt, duration }: VinylProgressProps) {
  const [progress, setProgress] = useState<number | null>(null);

  useFocusEffect(useCallback(() => {
    if (isCovered || !playedAt || !duration || getTrackProgress(playedAt, duration, playedAt) === null) return;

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
  }, [isCovered, playedAt, duration]));

  const center = size / 2;
  const radius = center - RING_STROKE / 2;
  const circumference = 2 * Math.PI * radius;

  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      accessible={progress !== null}
      accessibilityRole={progress === null ? undefined : 'progressbar'}
      accessibilityLabel={progress === null ? undefined : 'Avance estimado de la grabación'}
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

export function DialVivo({
  size, artworkUri, presenterArtworkUri, isLive = false, isCovered, visualizerState, track,
}: DialVivoProps) {
  const isFocused = useIsFocused();
  const isVisible = isFocused && !isCovered;
  const isSignalActive = visualizerState === 'playing';
  const isTuning = visualizerState === 'connecting';
  const reduceMotion = useReducedMotion();
  const cycle = useSharedValue(0);
  const rotationStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${reduceMotion ? 0 : cycle.value * 360}deg` }],
  }));
  const broadcastStyle = useAnimatedStyle(() => ({
    opacity: isSignalActive && !reduceMotion ? 0.83 + Math.cos(cycle.value * 2 * Math.PI) * 0.17 : 1,
  }));

  useFocusEffect(useCallback(() => {
    if (!isSignalActive || reduceMotion || isCovered) return;

    const updateCycle = (state: AppStateStatus) => {
      if (state === 'active') {
        const start = cycle.get() % 1;
        cycle.set(start);
        cycle.set(withRepeat(withTiming(start + 1, {
          duration: isLive ? Motion.haloPulseMs * 2 : Motion.vinylRotationMs,
          easing: Easing.linear,
        }), -1, false));
      } else {
        cancelAnimation(cycle);
      }
    };

    updateCycle(AppState.currentState);
    const subscription = AppState.addEventListener('change', updateCycle);
    return () => {
      cancelAnimation(cycle);
      subscription.remove();
    };
  }, [cycle, isCovered, isLive, isSignalActive, reduceMotion]));

  const rimGap = Math.max(5, size * 0.045);
  const discSize = size - rimGap * 2;
  const radius = discSize / 2;
  const fieldWidth = size * 1.5;
  const fieldHeight = fieldWidth * 0.9;
  const fieldPosition = { left: (size - fieldWidth) / 2, top: (size - fieldHeight) / 2 };

  return (
    <View style={[styles.center, { width: size, height: size }]}>
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.field, fieldPosition]}
      >
        <DialLighting width={fieldWidth} height={fieldHeight} isSignalActive={isSignalActive} />
        {isLive && (
          <Animated.View style={[StyleSheet.absoluteFill, broadcastStyle]}>
            <Svg width={fieldWidth} height={fieldHeight} viewBox="0 0 200 180">
              {BROADCAST_WAVES.map(({ path, width, opacity }) => (
                <Path
                  key={path}
                  d={path}
                  fill="none"
                  stroke={Colors.signalLight}
                  strokeWidth={width}
                  strokeLinecap="round"
                  opacity={opacity}
                />
              ))}
            </Svg>
          </Animated.View>
        )}
      </View>
      {!isLive && !isTuning && (
        <VinylProgress
          key={`${track?.played_at}-${track?.duration}`}
          size={size}
          isCovered={isCovered}
          playedAt={track?.played_at}
          duration={track?.duration}
        />
      )}
      {isTuning && <TuningSweep size={size} animate={isVisible && !reduceMotion} />}
      <Animated.View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.center, { width: discSize, height: discSize }, !isLive && rotationStyle]}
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
      </Animated.View>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}>
        <StationCover
          key={JSON.stringify([artworkUri, presenterArtworkUri])}
          artworkUri={artworkUri}
          presenterArtworkUri={presenterArtworkUri}
          size={discSize * 0.69}
          visualizerState={isVisible ? visualizerState : 'inactive'}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  field: { position: 'absolute' },
});

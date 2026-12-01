import { useEffect, useId } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Stop, type PathProps } from 'react-native-svg';
import { Durations, Easings } from '@/constants/motion';
import { Colors } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';

export type AudioVisualizerState = 'inactive' | 'connecting' | 'paused' | 'playing';

interface AudioVisualizerProps {
  size: number;
  state: AudioVisualizerState;
}

const AnimatedPath = Animated.createAnimatedComponent(Path);
const WAVE_AMPLITUDE = {
  inactive: 0.27,
  connecting: 0.36,
  paused: 0.51,
  playing: 1,
} satisfies Record<AudioVisualizerState, number>;
const WAVE_CYCLE_MS = 8800;
const waveTransition = { duration: Durations.normal, easing: Easing.bezier(...Easings.enter) };

function waveformPath(amplitude: number, phase: number): string {
  'worklet';
  const cycle = phase * 2 * Math.PI;
  const drift = Math.max(0, amplitude - WAVE_AMPLITUDE.paused);
  const leftTrough = 50 + 3 * amplitude + 3 * drift * Math.sin(3 * cycle);
  const leftCrest = 50 - 8 * amplitude - 6 * drift * Math.sin(2 * cycle + 0.8);
  const centerTrough = 50 + 13 * amplitude + 8 * drift * Math.sin(3 * cycle + 1.6);
  const rightCrest = 50 - 16 * amplitude - 7 * drift * Math.sin(4 * cycle + 2.4);
  const rightTrough = 50 + 7 * amplitude + 4 * drift * Math.sin(2 * cycle + 3.2);
  const releaseCrest = 50 - 3 * amplitude - 2 * drift * Math.sin(3 * cycle + 4);

  return `M18 50 C22 50 24 ${leftTrough} 27 ${leftTrough}
    C30 ${leftTrough} 31 ${leftCrest} 35 ${leftCrest}
    C39 ${leftCrest} 40 ${centerTrough} 44 ${centerTrough}
    C49 ${centerTrough} 50 ${rightCrest} 55 ${rightCrest}
    C60 ${rightCrest} 60 ${rightTrough} 65 ${rightTrough}
    C69 ${rightTrough} 70 ${releaseCrest} 74 ${releaseCrest}
    C77 ${releaseCrest} 79 50 82 50`;
}

export function AudioVisualizer({ size, state }: AudioVisualizerProps) {
  const gradientId = useId();
  const reduceMotion = useReducedMotion();
  const targetAmplitude = WAVE_AMPLITUDE[state];
  const amplitude = useSharedValue(targetAmplitude);
  const phase = useSharedValue(0);
  const isPlaying = state === 'playing';

  useEffect(() => {
    const updateWave = (appState: AppStateStatus) => {
      const canAnimate = appState === 'active' && !reduceMotion;
      amplitude.set(canAnimate ? withTiming(targetAmplitude, waveTransition) : targetAmplitude);

      if (canAnimate && isPlaying) {
        const start = phase.get() % 1;
        phase.set(start);
        phase.set(withRepeat(withTiming(start + 1, { duration: WAVE_CYCLE_MS, easing: Easing.linear }), -1));
      } else {
        cancelAnimation(phase);
      }
    };

    updateWave(AppState.currentState);
    const subscription = isPlaying && !reduceMotion ? AppState.addEventListener('change', updateWave) : undefined;
    return () => {
      cancelAnimation(amplitude);
      cancelAnimation(phase);
      subscription?.remove();
    };
  }, [amplitude, isPlaying, phase, reduceMotion, targetAmplitude]);

  const animatedProps = useAnimatedProps<PathProps>(() => {
    const waveAmplitude = reduceMotion ? targetAmplitude : amplitude.value;
    return {
      d: waveformPath(waveAmplitude, reduceMotion ? 0 : phase.value),
      opacity: 0.6 + 0.4 * waveAmplitude,
    };
  });

  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Defs>
        <LinearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="0%">
          <Stop offset="0%" stopColor={Colors.signal} stopOpacity={0.35} />
          <Stop offset="22%" stopColor={Colors.signal} />
          <Stop offset="49%" stopColor={Colors.signalLight} />
          <Stop offset="78%" stopColor={Colors.signal} />
          <Stop offset="100%" stopColor={Colors.signal} stopOpacity={0.35} />
        </LinearGradient>
      </Defs>
      <AnimatedPath
        animatedProps={animatedProps}
        fill="none"
        stroke={`url(#${gradientId})`}
        strokeWidth={size <= 56 ? 3.5 : 1.7}
        strokeLinecap="round"
      />
    </Svg>
  );
}

import { useEffect, useId } from 'react';
import { AppState, StyleSheet, View, type AppStateStatus } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';
import { Motion } from '@/constants/motion';
import { Colors } from '@/constants/theme';

const TICK_COUNT = 32;
const TICKS = Array.from({ length: TICK_COUNT }, (_, index) => {
  const angle = index / TICK_COUNT * 2 * Math.PI;
  const major = index % 4 === 0;
  const innerRadius = major ? 95 : 97;
  return {
    x1: 100 + Math.cos(angle) * innerRadius,
    y1: 100 + Math.sin(angle) * innerRadius,
    x2: 100 + Math.cos(angle) * 99,
    y2: 100 + Math.sin(angle) * 99,
    major,
  };
});

interface TuningSweepProps {
  size: number;
  animate: boolean;
}

export function TuningSweep({ size, animate }: TuningSweepProps) {
  const id = useId();
  const turn = useSharedValue(0);
  const rotation = useAnimatedStyle(() => ({
    transform: [{ rotate: `${animate ? turn.value * 360 : 0}deg` }],
  }));

  useEffect(() => {
    if (!animate) return;

    function updateTurn(state: AppStateStatus) {
      if (state !== 'active') {
        cancelAnimation(turn);
        return;
      }
      const start = turn.get() % 1;
      turn.set(start);
      turn.set(withRepeat(withTiming(start + 1, {
        duration: Motion.tuningSweepMs,
        easing: Easing.linear,
      }), -1));
    }

    updateTurn(AppState.currentState);
    const subscription = AppState.addEventListener('change', updateTurn);
    return () => {
      cancelAnimation(turn);
      subscription.remove();
    };
  }, [animate, turn]);

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={size} height={size} viewBox="0 0 200 200">
        <Circle cx={100} cy={100} r={92} fill="none" stroke={Colors.borderGlass} strokeWidth={1} />
        {TICKS.map(({ x1, y1, x2, y2, major }) => (
          <Line key={`${x2},${y2}`} x1={x1} y1={y1} x2={x2} y2={y2}
            stroke={major ? Colors.signalGlow : Colors.borderStrong}
            strokeWidth={major ? 1.4 : 0.9} strokeLinecap="round" />
        ))}
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, rotation]}>
        <Svg width={size} height={size} viewBox="0 0 200 200">
          <Defs>
            <LinearGradient id={id} x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor={Colors.signal} stopOpacity={0} />
              <Stop offset="56%" stopColor={Colors.signal} stopOpacity={0.6} />
              <Stop offset="100%" stopColor={Colors.signalLight} />
            </LinearGradient>
          </Defs>
          <Path d="M41 29.5 A92 92 0 0 1 171 41.5" fill="none" stroke={`url(#${id})`}
            strokeWidth={3.6} strokeLinecap="round" />
        </Svg>
      </Animated.View>
    </View>
  );
}

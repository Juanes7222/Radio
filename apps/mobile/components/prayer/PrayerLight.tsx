import { useId } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { Colors } from '@/constants/theme';

export function PrayerLight({ width = 136 }: { width?: number }) {
  const gradientId = useId();
  return (
    <View accessible={false} aria-hidden importantForAccessibility="no-hide-descendants" pointerEvents="none">
      <Svg width={width} height={width * 0.8} viewBox="0 0 150 120">
        <Defs>
          <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={Colors.signalLight} stopOpacity={0.35} />
            <Stop offset="1" stopColor={Colors.signal} stopOpacity={0.03} />
          </LinearGradient>
        </Defs>
        <Path d="M75 109C62 94 42 90 12 90C29 58 49 32 75 19C101 32 121 58 138 90C108 90 88 94 75 109Z" fill={`url(#${gradientId})`} />
        <Path d="M15 91C41 91 61 96 75 110C89 96 109 91 135 91M23 79C48 81 65 91 75 105C85 91 102 81 127 79M33 66C53 71 67 83 75 101C83 83 97 71 117 66M43 52C59 61 68 75 75 95C82 75 91 61 107 52" fill="none" stroke={Colors.signalLight} strokeOpacity={0.6} strokeWidth={1} />
        <Path d="M75 14V24M56 24L61 31M94 24L89 31" fill="none" stroke={Colors.signalLight} strokeWidth={1.2} strokeLinecap="round" />
        <Circle cx={75} cy={41} r={6} fill={Colors.textSoft} />
      </Svg>
    </View>
  );
}

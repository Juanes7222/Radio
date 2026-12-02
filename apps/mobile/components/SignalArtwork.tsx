import Svg, { Circle, G, Line, Path } from 'react-native-svg';
import {
  SIGNAL_ARCS, SIGNAL_TICKS, SIGNAL_TRACKS, SIGNAL_VIEW_BOX,
  SIGNAL_WAVE, SIGNAL_WAVE_CONNECTED, type SignalState,
} from '@radio/types';
import { Colors } from '@/constants/theme';

export function SignalArtwork({ state, size }: { state: SignalState; size: number }) {
  return (
    <Svg width={size} height={size * .75} viewBox={SIGNAL_VIEW_BOX} fill="none" aria-hidden>
      <Path d="M 0 120 H 320 M 160 0 V 240" stroke={Colors.signal} opacity={.12} />
      <G stroke={Colors.signal} opacity={.28}>
        {SIGNAL_TRACKS.map((radius) => <Circle key={radius} cx={160} cy={120} r={radius} />)}
        {SIGNAL_TICKS.map((tick, index) => <Line key={index} {...tick} />)}
      </G>
      <G stroke={Colors.signalLight} strokeLinecap="round" strokeWidth={2}>
        {SIGNAL_ARCS[state].map((arc) => <Path key={arc} d={arc} />)}
        <Path d={state === 'restored' ? SIGNAL_WAVE_CONNECTED : SIGNAL_WAVE} strokeWidth={2.6} />
      </G>
    </Svg>
  );
}

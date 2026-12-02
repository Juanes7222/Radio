import {
  SIGNAL_ARCS, SIGNAL_TICKS, SIGNAL_TRACKS, SIGNAL_VIEW_BOX,
  SIGNAL_WAVE, SIGNAL_WAVE_CONNECTED, type SignalState,
} from '@radio/types';

export function SignalArtwork({ state, className }: { state: SignalState; className?: string }) {
  return (
    <svg viewBox={SIGNAL_VIEW_BOX} fill="none" aria-hidden="true" className={className}>
      <path d="M 0 120 H 320 M 160 0 V 240" stroke="currentColor" opacity=".12" />
      <g stroke="currentColor" opacity=".28">
        {SIGNAL_TRACKS.map((radius) => <circle key={radius} cx="160" cy="120" r={radius} />)}
        {SIGNAL_TICKS.map((tick, index) => <line key={index} {...tick} />)}
      </g>
      <g stroke="currentColor" strokeLinecap="round" strokeWidth="2" className="service-signal-accent">
        {SIGNAL_ARCS[state].map((arc) => <path key={arc} d={arc} />)}
        <path d={state === 'restored' ? SIGNAL_WAVE_CONNECTED : SIGNAL_WAVE} strokeWidth="2.6" />
      </g>
    </svg>
  );
}

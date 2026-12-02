export type SignalState = 'maintenance' | 'offline' | 'unavailable' | 'audio' | 'checking' | 'restored';

export const SIGNAL_VIEW_BOX = '0 0 320 240';
export const SIGNAL_TRACKS = [42, 60, 78, 96] as const;
export const SIGNAL_TICKS = Array.from({ length: 48 }, (_, index) => {
  const angle = index * Math.PI / 24;
  const inner = index % 4 === 0 ? 108 : 112;
  return {
    x1: 160 + Math.cos(angle) * inner,
    y1: 120 + Math.sin(angle) * inner,
    x2: 160 + Math.cos(angle) * 116,
    y2: 120 + Math.sin(angle) * 116,
  };
});

export const SIGNAL_ARCS: Record<SignalState, readonly string[]> = {
  maintenance: ['M 76 74 A 96 96 0 0 1 225 49', 'M 226 161 A 78 78 0 0 1 123 189', 'M 103 102 A 60 60 0 0 1 170 61'],
  offline: ['M 76 74 A 96 96 0 0 1 121 32', 'M 207 182 A 78 78 0 0 1 162 198'],
  unavailable: ['M 76 74 A 96 96 0 0 1 207 36', 'M 218 172 A 78 78 0 0 1 112 182'],
  audio: ['M 76 74 A 96 96 0 0 1 142 26', 'M 235 139 A 78 78 0 0 1 192 191'],
  checking: ['M 76 74 A 96 96 0 0 1 246 77', 'M 236 139 A 78 78 0 0 1 101 171', 'M 103 102 A 60 60 0 0 1 184 65'],
  restored: ['M 64 120 A 96 96 0 1 1 69 150', 'M 238 120 A 78 78 0 1 1 233 93'],
};

export const SIGNAL_WAVE = 'M 121 120 H 133 L 140 109 L 147 128 H 152 M 168 112 H 173 L 180 131 L 187 120 H 199';
export const SIGNAL_WAVE_CONNECTED = 'M 121 120 H 133 L 140 109 L 147 128 L 153 103 L 164 137 L 173 112 L 180 131 L 187 120 H 199';

export const SERVICE_MESSAGES = {
  offline: 'Sin conexión a Internet',
  unavailable: 'No pudimos conectar con el servicio',
  audio: 'La señal de audio no está disponible',
  checking: 'Comprobando el estado…',
  restored: 'La señal de audio volvió.',
} as const;

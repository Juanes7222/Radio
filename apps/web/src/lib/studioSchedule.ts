const DAY = 86400;
const BOGOTA_OFFSET = 5 * 3600;

export function stationMidnight(timestamp: number): number {
  return Math.floor((timestamp - BOGOTA_OFFSET) / DAY) * DAY + BOGOTA_OFFSET;
}

export function stationTime(timestamp: number): string {
  return new Date(timestamp * 1000).toLocaleTimeString('es-CO', {
    timeZone: 'America/Bogota', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
}

export function categoryInk(color: string): string {
  if (!/^#[\da-f]{6}$/i.test(color)) return 'hsl(var(--primary-foreground))';
  const [red, green, blue] = [1, 3, 5].map(index => {
    const value = parseInt(color.slice(index, index + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  return luminance > 0.179 ? 'black' : 'white';
}

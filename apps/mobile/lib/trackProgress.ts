export function getTrackProgress(playedAt: number, duration: number, now: number): number | null {
  if (!Number.isFinite(playedAt) || playedAt <= 0 || !Number.isFinite(duration) || duration <= 0) {
    return null;
  }

  const elapsed = now - playedAt;
  return elapsed >= 0 && elapsed < duration ? elapsed / duration : null;
}

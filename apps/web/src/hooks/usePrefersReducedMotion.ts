import { useSyncExternalStore } from 'react';

const preference = typeof window === 'undefined'
  ? null
  : window.matchMedia('(prefers-reduced-motion: reduce)');

function subscribe(onChange: () => void): () => void {
  preference?.addEventListener('change', onChange);
  return () => preference?.removeEventListener('change', onChange);
}

function getSnapshot(): boolean {
  return preference?.matches ?? false;
}

export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

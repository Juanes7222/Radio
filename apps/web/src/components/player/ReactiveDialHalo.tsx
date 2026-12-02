import { useEffect, type RefObject } from 'react';
import { motion, useMotionValue, useTransform } from 'framer-motion';

export function ReactiveDialHalo({ analyserRef }: { analyserRef: RefObject<AnalyserNode | null> }) {
  const level = useMotionValue(0);
  const innerTransform = useTransform(() => `scale(${1 + level.get() * 0.12})`);
  const outerTransform = useTransform(() => `scale(${1 + level.get() * 0.08})`);
  const innerOpacity = useTransform(level, [0, 1], [0.18, 0.5]);
  const outerOpacity = useTransform(level, [0, 1], [0.1, 0.3]);
  const glowOpacity = useTransform(level, [0, 1], [0.2, 0.9]);

  useEffect(() => {
    const analyser = analyserRef.current;
    if (!analyser) return;

    const frequencies = new Uint8Array(analyser.frequencyBinCount);
    const bassBins = Math.min(18, frequencies.length);
    if (bassBins === 0) return;

    let frame = 0;
    let lastSample = 0;
    const sample = (now: number) => {
      frame = requestAnimationFrame(sample);
      if (now - lastSample < 80) return;

      lastSample = now;
      analyser.getByteFrequencyData(frequencies);
      let bass = 0;
      for (let index = 0; index < bassBins; index++) bass += frequencies[index];
      level.set(level.get() * 0.7 + (bass / bassBins / 255) * 0.3);
    };

    frame = requestAnimationFrame(sample);
    return () => cancelAnimationFrame(frame);
  }, [analyserRef, level]);

  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      <motion.div
        className="absolute -inset-5 rounded-full border border-primary/30 transition-transform duration-100 ease-out"
        style={{ transform: innerTransform, opacity: innerOpacity }}
      />
      <motion.div
        className="absolute -inset-8 rounded-full border border-primary/15 transition-transform duration-150 ease-out"
        style={{ transform: outerTransform, opacity: outerOpacity }}
      />
      <motion.div
        className="absolute -inset-2 rounded-full bg-[radial-gradient(circle,hsl(var(--primary)/0.2),transparent_70%)] blur-xl transition-opacity duration-100"
        style={{ opacity: glowOpacity }}
      />
    </div>
  );
}

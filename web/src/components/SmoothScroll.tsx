'use client';

import { useEffect } from 'react';

/**
 * Lenis, for a mouse wheel or a touchpad. Phones already scroll smoothly by themselves,
 * so they never load it, and neither does anybody who asked for less motion.
 */
export function SmoothScroll() {
  useEffect(() => {
    if (!matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)').matches) return;
    let stop = () => {};
    let gone = false;
    void import('lenis').then(({ default: Lenis }) => {
      if (gone) return;
      const lenis = new Lenis({ lerp: 0.11, autoRaf: true, anchors: true, stopInertiaOnNavigate: true });
      stop = () => lenis.destroy();
    });
    return () => {
      gone = true;
      stop();
    };
  }, []);
  return null;
}

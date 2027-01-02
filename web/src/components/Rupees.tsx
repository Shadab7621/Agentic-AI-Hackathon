'use client';

import React, { useEffect, useRef, useState } from 'react';
import { formatInr } from '@/lib/format';

const MS = 620;

/** An amount that counts to its new value when it changes. */
export function Rupees({ paise, className }: { paise: number; className?: string }) {
  const el = useRef<HTMLSpanElement>(null);
  const shown = useRef(paise);
  // React writes only the first value. After that the effect below owns the text.
  const [first] = useState(() => formatInr(paise));

  useEffect(() => {
    const from = shown.current;
    const write = (v: number) => {
      shown.current = v;
      if (el.current) el.current.textContent = formatInr(v);
    };
    if (from === paise || matchMedia('(prefers-reduced-motion: reduce)').matches) return write(paise);
    let frame = 0;
    let start = 0;
    const step = (now: number) => {
      start ||= now;
      const t = Math.min(1, (now - start) / MS);
      // Whole rupees on the way, and the exact amount at the end.
      write(t === 1 ? paise : Math.round((from + (paise - from) * (1 - (1 - t) ** 4)) / 100) * 100);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [paise]);

  return (
    <span ref={el} className={className}>
      {first}
    </span>
  );
}

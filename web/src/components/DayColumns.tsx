'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatInr } from '@/lib/format';
import { DEEP, depthOf, heightOf, listOf, type Day, type Scale } from '@/lib/week';
import { LANDED, LOOK } from './Go';
import { Rupees } from './Rupees';

/** The spring. It overshoots by about a fifth, and then settles. */
const PULL = 170;
const DRAG = 11.5;

interface Spring {
  x: number;
  v: number;
  to: number;
}

/** How far a column jumps, in pixels, for a graph of this height. */
const liftOf = (h: number) => Math.min(26, Math.max(11, h * 0.06));
/** 1 for the column under the pointer. Its neighbours duck a little, and the rest stay still. */
const push = (away: number) => (1 - 1.5 * away * away) * Math.exp(-1.2 * away * away);

/**
 * One column for each day, standing on a line that is ₹0. Hovering, tapping or using the
 * keyboard makes a column spring up, and shows the payments of that day.
 */
export function DayColumns({ days, before, scale, label = 'Balance at the end of each day' }: { days: Day[]; before?: number[]; scale: Scale; label?: string }) {
  const plot = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const springs = useRef<Spring[]>([]);
  /** A full column in pixels: its height, where it starts, and the height of its amount. */
  const full = useRef({ h: 200, y: 28, label: 24 });
  const frame = useRef(0);
  const last = useRef(0);
  const [open, setOpen] = useState<number | null>(null);
  /** The day of the payment that the pointer is on in the list below. */
  const [looked, setLooked] = useState<number | null>(null);
  const lit = open ?? looked;
  const day = open === null ? undefined : days[open];
  // The card keeps its text while it fades out.
  const [card, setCard] = useState<Day>(days[0]);
  const shown = day ?? card;

  const heights = useMemo(
    () => days.map((d) => ({ up: heightOf(d.balance, scale), down: depthOf(d.balance, scale), tall: scale.cut && d.balance > scale.limit })),
    [days, scale],
  );
  const live = useRef(heights);
  live.current = heights;

  /** Reads the sizes once, before anything moves, so that no frame has to wait for the layout. */
  function measure() {
    const col = plot.current?.querySelector<HTMLElement>('.up');
    const label = plot.current?.querySelector<HTMLElement>('.lv span');
    if (col && label && !frame.current) full.current = { h: col.offsetHeight, y: col.offsetTop, label: label.offsetHeight };
  }

  /** Moves the springs by one frame. It stops by itself when nothing moves. */
  function tick(now: number) {
    const box = plot.current;
    if (!box) return;
    const dt = Math.min(0.032, (now - (last.current || now - 16)) / 1000);
    last.current = now;
    const h = full.current.h;
    const lift = liftOf(h);
    let moving = false;
    springs.current.forEach((s, i) => {
      const col = box.children[i] as HTMLElement | undefined;
      const at = live.current[i];
      if (!col || !at) return;
      // Two half steps keep the spring steady when a phone drops frames.
      for (let n = 0; n < 2; n++) {
        s.v += ((s.to - s.x) * PULL - s.v * DRAG) * (dt / 2);
        s.x += s.v * (dt / 2);
      }
      if (Math.abs(s.to - s.x) < 0.002 && Math.abs(s.v) < 0.02) {
        s.x = s.to;
        s.v = 0;
      } else moving = true;
      const size = Math.max(10, (at.up || at.down) * h);
      const px = s.x * lift;
      col.style.setProperty('--sy', Math.max(0.4, (size + px) / size).toFixed(4));
      col.style.setProperty('--sx', (1 + s.x * 0.045).toFixed(4));
      col.style.setProperty('--dy', `${(at.down ? px : -px).toFixed(2)}px`);
    });
    if (moving) frame.current = requestAnimationFrame(tick);
    else frame.current = last.current = 0;
  }
  function wake() {
    measure();
    if (!frame.current) frame.current = requestAnimationFrame(tick);
  }

  /** `at` is where the pointer is, counted in columns. Null lets everything go. */
  function lean(at: number | null) {
    while (springs.current.length < days.length) springs.current.push({ x: 0, v: 0, to: 0 });
    springs.current.length = days.length;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    springs.current.forEach((s, i) => (s.to = at === null ? 0 : push(i + 0.5 - at)));
    wake();
  }
  function pluck(i: number, force = 17) {
    const s = springs.current[i];
    if (!s || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    s.v += force;
    wake();
  }
  function show(i: number | null) {
    if (i !== null) setCard(days[i]);
    setOpen(i);
  }

  const indexAt = (x: number) => {
    const box = plot.current!.getBoundingClientRect();
    return Math.min(days.length - 0.001, Math.max(0, ((x - box.left) / box.width) * days.length));
  };
  function onMove(e: React.PointerEvent) {
    const at = indexAt(e.clientX);
    lean(at);
    if (open !== Math.floor(at)) show(Math.floor(at));
  }
  function letGo() {
    lean(null);
    show(null);
  }

  // On a phone the card stays after a tap, until the next tap somewhere else.
  useEffect(() => {
    if (open === null) return;
    const away = (e: PointerEvent) => {
      if (!plot.current?.contains(e.target as Node)) letGo();
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && letGo();
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
    };
  });
  // After the trip from the other page, the columns land one after the other.
  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const land = () => {
      lean(null);
      days.forEach((_, i) => timers.push(setTimeout(() => pluck(i, -18), i * 55)));
    };
    window.addEventListener(LANDED, land);
    return () => {
      window.removeEventListener(LANDED, land);
      timers.forEach(clearTimeout);
    };
    // The number of days is all that it needs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days.length]);
  useEffect(() => {
    const look = (e: Event) => {
      const id = (e as CustomEvent<string | null>).detail;
      const i = days.findIndex((d) => d.payments.some((p) => p.id === id));
      lean(i < 0 ? null : i + 0.5);
      setLooked(i < 0 ? null : i);
    };
    window.addEventListener(LOOK, look);
    return () => window.removeEventListener(LOOK, look);
  });
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  // Puts the card over its column: above the amount if there is room, otherwise inside the column.
  useEffect(() => {
    const box = plot.current;
    const el = tip.current;
    if (!box || !el || open === null || !heights[open]) return;
    measure();
    const { h, y: start } = full.current;
    const top = start + h * (1 - heights[open].up);
    const above = top - full.current.label - liftOf(h) - 8 - el.offsetHeight;
    const y = heights[open].down ? top - 12 - el.offsetHeight : above >= 0 ? above : top + 12;
    const middle = ((open + 0.5) / days.length) * box.clientWidth;
    const x = Math.min(box.clientWidth - el.offsetWidth, Math.max(0, middle - el.offsetWidth / 2));
    el.style.setProperty('--x', `${x}px`);
    el.style.setProperty('--ty', `${Math.max(0, y)}px`);
    el.style.setProperty('--ox', `${middle - x}px`);
  }, [open, heights, days.length]);

  return (
    <div className="cols" style={{ '--n': days.length } as React.CSSProperties} role="group" aria-label={label}>
      <div className="in">
        <div
          ref={plot}
          className={lit === null ? 'plot' : 'plot lit'}
          onPointerMove={onMove}
          onPointerDown={(e) => {
            onMove(e);
            pluck(Math.floor(indexAt(e.clientX)));
          }}
          onPointerLeave={(e) => e.pointerType === 'mouse' && letGo()}
          onPointerUp={(e) => e.pointerType !== 'mouse' && lean(null)}
          onPointerCancel={letGo}
        >
          {days.map((d, i) => {
            const { up, down, tall } = heights[i];
            const was = before?.[i];
            return (
              <button
                key={d.key}
                type="button"
                className={`col${lit === i ? ' on' : ''}${down ? ' neg' : ''}${tall ? ' tall' : ''}${was !== undefined && was !== d.balance ? ' moved' : ''}`}
                style={{ '--i': i, '--f': up, '--g': down / DEEP, '--y': down ? down : -up, '--w': -heightOf(was ?? 0, scale) } as React.CSSProperties}
                aria-label={d.words ? `${d.long}: ${d.words.level}. ${d.words.note}` : `${d.long}: ${formatInr(d.balance)}. ${d.payments.map((p) => `${p.name} ${formatInr(p.amount_paise)}${p.paused ? ', paused' : ''}`).join(', ')}`}
                onFocus={(e) => {
                  if (!e.currentTarget.matches(':focus-visible')) return;
                  lean(i + 0.5);
                  show(i);
                }}
                onBlur={letGo}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && pluck(i)}
              >
                <span className="bar">
                  <i className="up" />
                  <i className="cut" />
                  <i className="dn" />
                </span>
                <i className="was" />
                <span className="lv">
                  {d.words ? <span>{d.words.level}</span> : <Rupees paise={d.balance} />}
                </span>
              </button>
            );
          })}
          <div ref={tip} className={day ? 'tip on' : 'tip'} aria-hidden="true">
            <b>{shown.long}</b>
            {shown.words && <span>{shown.words.note}</span>}
            {!shown.words && shown.payments.length === 0 && <span>In the account now</span>}
            {shown.payments.map((p) => (
              <span key={p.id} className={p.paused ? 'off' : undefined}>
                {p.name}
                <em>{p.paused ? 'Paused' : `−${formatInr(p.amount_paise)}`}</em>
              </span>
            ))}
            {!shown.words && (
              <span className="sum">
                {shown.balance < 0 ? 'Short' : 'Left'}
                <em>{formatInr(Math.abs(shown.balance))}</em>
              </span>
            )}
          </div>
        </div>
        <div className="days" aria-hidden="true">
          {days.map((d, i) => {
            const names = d.payments.filter((p) => !p.paused).map((p) => p.name);
            return (
              <span key={d.key} className={lit === i ? 'on' : undefined} style={{ '--i': i } as React.CSSProperties}>
                <b>{d.label}</b>
                <small>{d.words ? d.words.under : names.length > 2 ? `${names.length} payments` : listOf(names).replace(' and ', ', ') || (d.payments.length ? 'All paused' : '')}</small>
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}

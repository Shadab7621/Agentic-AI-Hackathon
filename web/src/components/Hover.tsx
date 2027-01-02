'use client';

import { useEffect } from 'react';

/** Lists with one highlight that glides from row to row. The same list stands in globals.css. */
const GLIDE: [box: string, item: string][] = [
  ['aside nav', 'a:not([aria-current])'],
  ['.pays ul', 'li'],
  ['.fix fieldset', 'label'],
  ['.rl ul', 'li'],
  ['.atk', 'h2'],
  ['.talk ul', 'li'],
];
const BOXES = GLIDE.map(([box]) => box).join(',');
const LAST = 4;

/** How fast things follow the pointer. The front edge of the highlight leads, and the back edge trails. */
const LEAD = 11;
const TRAIL = 7.5;
const MAGNET = 8;
/** The target itself eases over too, so nothing sets off with a jolt. */
const EASE = 20;
/** The highlight needs this long to fade away. Coming back sooner, it goes on from where it was. */
const FADE = 400;

/**
 * A value that glides to its target and keeps its speed when the target changes on the way.
 * A CSS transition starts again from a standstill each time, and that is what feels jerky.
 */
interface Follow {
  x: number;
  v: number;
  /** Where it has to end up, and the point on the way there that it follows now. */
  goal: number;
  to: number;
  rate: number;
}
const follow = (x: number, rate: number): Follow => ({ x, v: 0, goal: x, to: x, rate });

/** One frame of a spring that never overshoots, worked out exactly, so dropped frames do not matter. */
function step(f: Follow, dt: number) {
  f.to += (f.goal - f.to) * (1 - Math.exp(-EASE * dt));
  const away = f.x - f.to;
  const push = (f.v + f.rate * away) * dt;
  const fall = Math.exp(-f.rate * dt);
  f.x = f.to + (away + push) * fall;
  f.v = (f.v - f.rate * push) * fall;
  if (Math.abs(f.x - f.goal) > 0.04 || Math.abs(f.v) > 1) return true;
  f.x = f.to = f.goal;
  f.v = 0;
  return false;
}

interface Glide {
  top: Follow;
  bottom: Follow;
  left: number;
}
interface Pull {
  x: Follow;
  y: Follow;
}

/**
 * What a mouse adds, for the whole site with three listeners:
 * the gliding highlight, the side from which a button fills, and its small pull to the pointer.
 * The drawing is done in globals.css. A phone never starts this.
 */
export function Hover() {
  useEffect(() => {
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const glides = new Map<HTMLElement, Glide>();
    const pulls = new Map<HTMLElement, Pull>();
    let box: HTMLElement | null = null;
    let item: Element | null = null;
    let button: HTMLElement | null = null;
    let rect = new DOMRect();
    let frame = 0;
    let last = 0;

    function tick(now: number) {
      const dt = Math.min(0.05, Math.max(0.001, (now - (last || now - 16)) / 1000));
      last = now;
      let moving = false;
      glides.forEach((g, el) => {
        const a = step(g.top, dt);
        const b = step(g.bottom, dt);
        draw(el, g);
        if (a || b) moving = true;
        else if (el !== box && now - g.left > FADE) glides.delete(el);
      });
      pulls.forEach((p, el) => {
        const a = step(p.x, dt);
        const b = step(p.y, dt);
        el.style.translate = `${p.x.x.toFixed(2)}px ${p.y.x.toFixed(2)}px`;
        if (a || b) moving = true;
        else if (el !== button) {
          el.style.translate = '';
          pulls.delete(el);
        }
      });
      if (moving) frame = requestAnimationFrame(tick);
      else frame = last = 0;
    }
    function wake() {
      if (!frame) frame = requestAnimationFrame(tick);
    }
    function draw(el: HTMLElement, g: Glide) {
      el.style.setProperty('--gt', `${g.top.x.toFixed(2)}px`);
      el.style.setProperty('--gb', `calc(100% - ${g.bottom.x.toFixed(2)}px)`);
    }
    function dim() {
      if (!box) return;
      box.removeAttribute('data-lit');
      const g = glides.get(box);
      if (g) g.left = performance.now();
      item = null;
    }

    function light(target: Element) {
      const nextBox = target.closest<HTMLElement>(BOXES);
      if (nextBox !== box) {
        dim();
        box = nextBox;
      }
      if (!box) return;
      const wanted = GLIDE.find(([b]) => box!.matches(b))![1];
      const next = target.closest(wanted);
      if (!next || !box.contains(next)) {
        // The page that is open already has its own mark, so the highlight steps aside.
        if (target.closest('[aria-current]')) dim();
        return;
      }
      if (next === item) return;
      item = next;
      const a = box.getBoundingClientRect();
      const b = next.getBoundingClientRect();
      const top = b.top - a.top;
      const bottom = b.bottom - a.top;
      let g = glides.get(box);
      const gone = !box.hasAttribute('data-lit') && (!g || performance.now() - g.left > FADE);
      if (!g || gone || still.matches) {
        glides.forEach((_, el) => !el.isConnected && glides.delete(el));
        g = { top: follow(top, LEAD), bottom: follow(bottom, LEAD), left: 0 };
        glides.set(box, g);
        draw(box, g);
      } else {
        // The edge in front runs ahead and the other one follows, so the highlight stretches a little.
        const down = top > g.top.x;
        g.top.goal = top;
        g.bottom.goal = bottom;
        g.top.rate = down ? TRAIL : LEAD;
        g.bottom.rate = down ? LEAD : TRAIL;
        wake();
      }
      box.setAttribute('data-lit', '');
    }

    /** Which fifth of the button the pointer is in. The fill starts there and runs outwards. */
    const side = (x: number) => String(Math.min(LAST, Math.max(0, Math.floor(((x - rect.left) / rect.width) * (LAST + 1)))));

    function over(e: PointerEvent) {
      const target = e.target as Element;
      if (!target.closest) return;
      light(target);
      const next = target.closest<HTMLElement>('.btn, .chips button, .drop-zone, .lnk');
      if (next === button) return;
      leave(e);
      button = next;
      if (!button) return;
      rect = button.getBoundingClientRect();
      button.style.setProperty('--from', side(e.clientX));
    }
    function leave(e: PointerEvent) {
      if (!button) return;
      button.style.setProperty('--from', side(e.clientX));
      const p = pulls.get(button);
      if (p) {
        p.x.goal = p.y.goal = 0;
        wake();
      }
      button = null;
    }
    function move(e: PointerEvent) {
      if (!button || still.matches || !button.matches('.btn:not(:disabled)')) return;
      let p = pulls.get(button);
      if (!p) pulls.set(button, (p = { x: follow(0, MAGNET), y: follow(0, MAGNET) }));
      p.x.goal = ((e.clientX - rect.left) / rect.width - 0.5) * 8;
      p.y.goal = ((e.clientY - rect.top) / rect.height - 0.5) * 6;
      wake();
    }
    function gone(e: PointerEvent) {
      if (e.relatedTarget) return;
      leave(e);
      dim();
      box = null;
    }

    document.addEventListener('pointerover', over, { passive: true });
    document.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerout', gone, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerover', over);
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerout', gone);
    };
  }, []);
  return null;
}

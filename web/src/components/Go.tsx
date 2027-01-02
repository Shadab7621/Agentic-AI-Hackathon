'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

/** Sent when the page has arrived. DayColumns answers it with a bounce. */
export const LANDED = 'closecall-landed';
/** Sent when the pointer is on a payment in the list. Its day in the graph answers. */
export const LOOK = 'closecall-look';
export const lookAt = (payment: string | null) => window.dispatchEvent(new CustomEvent(LOOK, { detail: payment }));

/** Waits until the next page is there. On the live site that includes a short wait for the week itself. */
function arrival(wanted: string): Promise<void> {
  return new Promise((done) => {
    const began = performance.now();
    const look = () => {
      const late = performance.now() - began;
      const there = document.querySelector(wanted);
      const ready = there && (!there.querySelector('.loading') || late > 450);
      if (!ready && late < 2500) return void setTimeout(look, 12);
      // The page has its own entrance. Here the transition is the entrance.
      document.querySelector<HTMLElement>('.enter')?.style.setProperty('animation', 'none');
      done();
    };
    setTimeout(look, 0);
  });
}

/**
 * A link between the front page and the rest. To the dashboard, the blue page folds into the
 * blue card, the columns travel with it, and they bounce when they land. To any other page,
 * the blue page sinks through the floor. The styles are at the end of globals.css.
 */
export function Go({ href, children, ...rest }: { href: string } & Omit<React.ComponentProps<typeof Link>, 'href'>) {
  const router = useRouter();

  function onClick(e: React.MouseEvent<HTMLAnchorElement>) {
    const newTab = e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0;
    if (newTab || !document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    e.preventDefault();
    const root = document.documentElement;
    if (root.classList.contains('going')) return;
    // The last section of the front page is blue too, so from there that section folds.
    const fromEnd = Boolean(e.currentTarget.closest('.end'));
    const folds = href === '/week' || (href === '/' && document.querySelector('.verdict'));
    root.classList.add('going', folds ? 'folds' : 'sinks');
    root.classList.toggle('from-end', fromEnd);
    const change = document.startViewTransition(() => {
      router.push(href);
      return arrival(href === '/' ? '.front' : '.app main');
    });
    const clean = () => {
      root.classList.remove('going', 'folds', 'sinks', 'from-end');
      window.dispatchEvent(new Event(LANDED));
    };
    change.ready.catch(() => {});
    change.finished.then(clean, clean);
  }

  return (
    <Link href={href} {...rest} onClick={onClick}>
      {children}
    </Link>
  );
}

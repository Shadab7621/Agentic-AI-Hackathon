'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useApp } from './AppProvider';
import { Go } from './Go';
import { Icon, Logo } from './Icon';
import { ThemeButton } from './Theme';

const PAGES = [
  { href: '/week', label: 'Home', icon: 'home' },
  { href: '/ask', label: 'Ask', icon: 'ask' },
  { href: '/money', label: 'Spending', icon: 'spending' },
  { href: '/trick', label: 'Tests', icon: 'tests' },
  { href: '/rules', label: 'Rules', icon: 'rules' },
  // A phone has room for five. There, Home links to the approvals.
  { href: '/approvals', label: 'Approvals', icon: 'approvals' },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { actions, aiOn, toggleAi, error, reload, isLiveApi, startOver, isOwnFile } = useApp();
  const waiting = actions.filter((a) => a.status === 'pending' && Date.parse(a.expires_at) > Date.now()).length;
  const now = PAGES.findIndex((p) => path.startsWith(p.href));

  return (
    <div className="app">
      <a className="skip" href="#main">
        Skip to the page
      </a>
      <aside>
        <Go className="brand" href="/">
          <Logo />
          Close Call
        </Go>
        <nav aria-label="Main" style={{ '--at': now } as React.CSSProperties} data-at={now}>
          {now >= 0 && <i className="here" />}
          {PAGES.map(({ href, label, icon }, i) => (
            <Link key={href} href={href} aria-current={i === now ? 'page' : undefined}>
              <Icon name={icon} />
              <span>{label}</span>
              {href === '/approvals' && waiting > 0 && <b className="count">{waiting}</b>}
            </Link>
          ))}
        </nav>
        <div className="foot">
          <p>{isLiveApi ? 'Connected to the live server.' : 'Demo mode. Sample data, no server.'}</p>
          {isOwnFile && (
            <button type="button" className="text" onClick={() => void startOver()}>
              Back to the sample week
            </button>
          )}
          <ThemeButton withText />
        </div>
      </aside>

      <main id="main" tabIndex={-1}>
        {error && (
          <div role="alert" className="note bad-note">
            <p>{error}</p>
            <button type="button" className="btn soft" onClick={() => void reload()}>
              Try again
            </button>
          </div>
        )}
        {!aiOn && (
          <div className="note">
            <p>
              <b>The AI is off.</b> The forecast, the fixes and the rules still work, because code does all of them.
            </p>
            <button type="button" className="btn soft" onClick={() => void toggleAi()}>
              Turn it on
            </button>
          </div>
        )}
        <div className="enter" key={path}>
          {children}
        </div>
      </main>
    </div>
  );
}

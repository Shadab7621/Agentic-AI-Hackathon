'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  CalendarClock,
  Wallet,
  Upload,
  ShieldCheck,
  Scale,
  FlaskConical,
  Power,
} from 'lucide-react';
import { useApp } from './AppProvider';

const NAV_ITEMS = [
  { href: '/', label: 'Plan', icon: CalendarClock },
  { href: '/money', label: 'Money', icon: Wallet },
  { href: '/upload', label: 'Upload', icon: Upload },
  { href: '/approvals', label: 'Approve', icon: ShieldCheck },
  { href: '/rules', label: 'Rules', icon: Scale },
  { href: '/trick', label: 'Trick it', icon: FlaskConical },
];

const MOBILE_NAV = NAV_ITEMS.slice(0, 5);

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { aiOn, toggleAi, isLiveApi, sessionId, actions, error, reload } = useApp();
  const pendingCount = actions.filter((a) => a.status === 'pending').length;

  return (
    <div className="min-h-screen flex flex-col bg-[var(--color-paper)] text-[var(--color-ink)]">
      {/* Top editorial masthead */}
      <header className="sticky top-0 z-30 bg-[var(--color-paper)]/95 backdrop-blur-sm border-b border-[var(--color-border)]">
        <div className="max-w-[1080px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link href="/" className="flex items-baseline gap-2.5 group shrink-0">
              <span className="font-serif-editorial text-[1.45rem] leading-none tracking-[-0.015em] text-[var(--color-ink)]">
                Close Call
              </span>
              <span className="hidden sm:inline eyebrow text-[10px] tracking-[0.16em] text-[var(--color-faint)]">
                FinPilot
              </span>
            </Link>
          </div>

          {/* Desktop nav */}
          <nav aria-label="Main navigation" className="hidden md:flex items-center gap-1">
            {NAV_ITEMS.map(({ href, label }) => {
              const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`relative px-3 py-1.5 text-[13px] font-medium rounded-[4px] transition-colors ${
                    active
                      ? 'bg-[var(--color-surface)] text-[var(--color-ink)] border border-[var(--color-border)]'
                      : 'text-[var(--color-muted)] hover:text-[var(--color-ink)] border border-transparent'
                  }`}
                >
                  {label}
                  {href === '/approvals' && pendingCount > 0 && (
                    <span className="ml-1.5 inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-[var(--color-accent)] text-white text-[10px] font-mono-ledger">
                      {pendingCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Global AI off switch */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleAi}
              aria-pressed={aiOn}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono-ledger font-medium border transition-colors cursor-pointer ${
                aiOn
                  ? 'bg-[var(--color-ai-soft)] text-[var(--color-ai)] border-[var(--color-ai-border)] hover:bg-[#e3ecfa]'
                  : 'bg-[var(--color-surface-subtle)] text-[var(--color-muted)] border-[var(--color-border-strong)] hover:text-[var(--color-ink)]'
              }`}
              title="Toggle AI explanations on or off. Forecast and rules always work via code."
            >
              <Power className="w-3 h-3" />
              <span>AI: {aiOn ? 'ON' : 'OFF'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1 max-w-[1080px] w-full mx-auto px-4 sm:px-6 pt-5 pb-24 md:pt-8 md:pb-12">
        {error && (
          <div
            role="alert"
            className="mb-5 px-3.5 py-2.5 rounded-[6px] border border-[var(--color-accent-border)] bg-[var(--color-accent-soft)] flex flex-wrap items-center justify-between gap-2 text-[13px]"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void reload()}
              className="text-[12px] font-mono-ledger underline underline-offset-2 cursor-pointer"
            >
              Try again
            </button>
          </div>
        )}
        {!aiOn && (
          <div className="mb-5 px-3.5 py-2.5 rounded-[6px] border border-[var(--color-border-strong)] bg-[var(--color-surface-subtle)] flex flex-wrap items-center justify-between gap-2 text-[13px]">
            <span className="text-[var(--color-ink)]">
              <strong className="font-mono-ledger text-[11px] uppercase tracking-[0.12em] mr-2">
                AI Switched Off
              </strong>
              Forecast, smallest fix, and approval rules still work — because code decides, not AI.
            </span>
            <button
              type="button"
              onClick={toggleAi}
              className="text-[12px] font-mono-ledger underline underline-offset-2 text-[var(--color-ink)] cursor-pointer"
            >
              Turn on
            </button>
          </div>
        )}
        {children}
      </main>

      {/* Quiet ledger footer */}
      <footer className="hidden md:block border-t border-[var(--color-border)] bg-[var(--color-paper)]">
        <div className="max-w-[1080px] mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-ledger text-[var(--color-faint)]">
          <span>CODE DECIDES · AI EXPLAINS · YOU APPROVE</span>
          <span className="flex items-center gap-3">
            <span>{isLiveApi ? 'LIVE' : 'DEMO MODE · SAMPLE DATA'}</span>
            <span className="text-[var(--color-border-strong)]">|</span>
            <span>SESSION {sessionId.slice(0, 11)}</span>
          </span>
        </div>
      </footer>

      {/* Mobile sticky bottom navigation */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[var(--color-surface)]/95 backdrop-blur-sm border-t border-[var(--color-border)] px-1 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-16">
          {MOBILE_NAV.map(({ href, label, icon: Icon }) => {
            const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                  active ? 'text-[var(--color-accent)]' : 'text-[var(--color-muted)]'
                }`}
              >
                <Icon className="w-4 h-4" strokeWidth={active ? 2.2 : 1.75} />
                <span>{label}</span>
                {href === '/approvals' && pendingCount > 0 && (
                  <span className="absolute top-2 right-5 w-2 h-2 rounded-full bg-[var(--color-accent)]" />
                )}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

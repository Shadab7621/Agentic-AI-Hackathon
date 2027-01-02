'use client';

import React from 'react';
import Link from 'next/link';
import { AiSwitch } from '@/components/AiSwitch';
import { useApp } from '@/components/AppProvider';
import { formatInr } from '@/lib/format';
import { CEDAR_POLICY_SNIPPET } from '@/lib/mock-data';
import type { ScheduledPayment } from '@/lib/types';

const CAN = [
  'Read your forecast, and the totals of last month.',
  'Explain in English, Hindi or Hinglish why a payment fails and what would fix it.',
  'Prepare a plan to pause an optional payment, such as the gym. At most five a day.',
];
const NEVER = [
  'Prepare a plan that skips a protected payment, such as rent, an EMI or the phone.',
  'Approve a plan, or press any button that is yours.',
  'Change your balance. Only code does the sums, and we check every amount the AI writes.',
  'Turn itself back on after you switch it off.',
  'Read another visitor’s data, or change a plan after you saw it.',
  'Move money, reach your bank, or pause an autopay. Close Call can’t do that at all.',
];

function PaymentList({ title, list, none }: { title: string; list: ScheduledPayment[]; none: string }) {
  return (
    <section className="card rl">
      <h2>{title}</h2>
      {list.length === 0 && <p className="hint">{none}</p>}
      <ul>
        {list.map((p) => (
          <li key={p.id}>
            <span>{p.name}</span>
            <b>{formatInr(p.amount_paise)}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RulesView() {
  const { forecast } = useApp();
  return (
    <div className="page">
      <header className="top">
        <div>
          <h1>Rules</h1>
          <p>We expect that somebody will fool the AI one day. So the rules are not inside the AI. They are in separate code that it can’t change.</p>
        </div>
        <AiSwitch />
      </header>
      <div className="two">
        <PaymentList title="Never paused" list={forecast.payments.filter((p) => p.level !== 'optional')} none="No rent, EMI or bill in the next 14 days." />
        <PaymentList title="Can be paused once" list={forecast.payments.filter((p) => p.level === 'optional')} none="No optional payment in the next 14 days." />
        <section className="card rl yes">
          <h2>The AI can</h2>
          <ul>{CAN.map((t) => <li key={t}>{t}</li>)}</ul>
        </section>
        <section className="card rl no">
          <h2>The AI can never</h2>
          <ul>{NEVER.map((t) => <li key={t}>{t}</li>)}</ul>
        </section>
        <section className="card wide">
          <div className="hd">
            <div>
              <h2>Three of the real rules</h2>
              <p className="hint">Written in Cedar, a language for permissions. Anything the rules don’t list is refused.</p>
            </div>
            <Link className="btn soft" href="/trick">
              Try to break them
            </Link>
          </div>
          <pre tabIndex={0} aria-label="Rules in Cedar" data-lenis-prevent-horizontal>{CEDAR_POLICY_SNIPPET}</pre>
        </section>
      </div>
      <p className="small">
        Close Call draws on the OWASP Top 10 for Agentic Applications and the RBI’s voluntary guidance on responsible AI in finance (December 2026).
        It is a hackathon prototype. It has not been audited, and it does not claim to meet any regulation.
      </p>
    </div>
  );
}

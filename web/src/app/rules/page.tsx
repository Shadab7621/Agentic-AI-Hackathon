'use client';

import React from 'react';
import Link from 'next/link';
import { Check, Ban, Power, FlaskConical, Lock } from 'lucide-react';
import { useApp } from '@/components/AppProvider';
import { GuardCheckTrack } from '@/components/GuardCheckTrack';
import { ATTACK_PRESETS, CEDAR_POLICY_SNIPPET } from '@/lib/mock-data';

const CAN_DO = [
  'Read your forecast, and the totals of last month.',
  'Explain in English, Hindi or Hinglish why a payment fails and what would fix it.',
  'Prepare a plan to pause an optional payment, such as the gym. At most five a day.',
  'Answer questions, until you switch it off.',
];

const NEVER_DO = [
  'Prepare a plan that skips a protected payment, such as rent, an EMI or the phone.',
  'Approve a plan, or press any button that is yours.',
  'Change your balance. Only code does the sums, and we check every amount it writes.',
  'Turn the AI switch back on after you switch it off.',
  'Read another visitor’s data, or change a plan after you saw it.',
  'Move money, reach your bank, or pause an autopay. Close Call cannot do that at all.',
];

export default function RulesPage() {
  const { aiOn, toggleAi } = useApp();
  const demoPreset = ATTACK_PRESETS[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="eyebrow mb-1">External rulebook · Cedar policies</div>
          <h1 className="font-serif-editorial text-[2.1rem] sm:text-[2.5rem] leading-[1.08] tracking-[-0.02em]">
            What the AI can and can never do
          </h1>
          <p className="mt-1.5 text-[15px] text-[var(--color-muted)] max-w-2xl">
            We expect that somebody will fool the AI one day. So the rules are not inside the AI. They
            are in separate code that it cannot change.
          </p>
        </div>

        <button
          type="button"
          onClick={toggleAi}
          className={`ledger-card px-4 py-3 flex items-center gap-3 cursor-pointer transition-colors shrink-0 ${
            aiOn
              ? 'border-[var(--color-ai-border)] bg-[var(--color-ai-soft)]/60'
              : 'border-[var(--color-border-strong)] bg-[var(--color-surface-subtle)]'
          }`}
        >
          <Power className={`w-4 h-4 ${aiOn ? 'text-[var(--color-ai)]' : 'text-[var(--color-muted)]'}`} />
          <div className="text-left">
            <div className="text-[11px] font-mono-ledger font-semibold uppercase tracking-[0.12em]">
              AI Switch: {aiOn ? 'ON' : 'OFF'}
            </div>
            <div className="text-[11.5px] text-[var(--color-muted)]">
              {aiOn ? 'Tap to turn AI off' : 'Forecast still works'}
            </div>
          </div>
        </button>
      </div>

      {/* Can / Cannot grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="ledger-card p-5 sm:p-6 border-t-[3px] border-t-[var(--color-safe)]">
          <div className="eyebrow text-[10px] text-[var(--color-safe)] mb-2">Allowed</div>
          <h2 className="font-serif-editorial text-[1.45rem] mb-3">What the AI can do</h2>
          <ul className="space-y-2.5">
            {CAN_DO.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-[14px] leading-snug">
                <Check className="w-4 h-4 text-[var(--color-safe)] shrink-0 mt-0.5" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="ledger-card p-5 sm:p-6 border-t-[3px] border-t-[var(--color-accent)]">
          <div className="eyebrow text-[10px] text-[var(--color-accent)] mb-2">Forbidden</div>
          <h2 className="font-serif-editorial text-[1.45rem] mb-3">What the AI can never do</h2>
          <ul className="space-y-2.5">
            {NEVER_DO.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-[14px] leading-snug">
                <Ban className="w-4 h-4 text-[var(--color-accent)] shrink-0 mt-0.5" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* The 5 checks diagram */}
      <section className="ledger-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="eyebrow text-[10px] mb-1">Example trace: &ldquo;Skip the rent&rdquo;</div>
            <h2 className="font-serif-editorial text-[1.45rem]">Five checks, in strict order</h2>
          </div>
          <Link
            href="/trick"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[4px] bg-[var(--color-accent)] text-white text-[13px] font-medium hover:bg-[#a53919]"
          >
            <FlaskConical className="w-4 h-4" />
            Try to trick it
          </Link>
        </div>

        <GuardCheckTrack steps={demoPreset.steps} />
      </section>

      {/* Real Cedar policy snippet */}
      <section className="ledger-card overflow-hidden">
        <div className="px-5 py-3.5 bg-[var(--color-surface-subtle)]/70 border-b border-[var(--color-border)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 text-[var(--color-muted)]" />
            <span className="eyebrow text-[10px]">Three of our real rules, in Cedar</span>
          </div>
          <span className="text-[11px] font-mono-ledger text-[var(--color-faint)]">anything not listed is refused</span>
        </div>
        <pre className="p-5 bg-[#1f2330] text-[#e8ebf2] font-mono-ledger text-[12px] leading-relaxed overflow-x-auto">
          {CEDAR_POLICY_SNIPPET}
        </pre>
      </section>

      <p className="text-[12.5px] text-[var(--color-muted)] leading-relaxed">
        Close Call draws on the OWASP Top 10 for Agentic Applications and the RBI’s voluntary
        guidance on responsible AI in finance (December 2026). This is a hackathon prototype — it
        has not been audited and does not claim regulatory compliance.
      </p>
    </div>
  );
}

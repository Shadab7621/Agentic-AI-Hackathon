'use client';

import React from 'react';
import Link from 'next/link';
import { Check, Ban, Power, FlaskConical, Lock } from 'lucide-react';
import { useApp } from '@/components/AppProvider';
import { GuardCheckTrack } from '@/components/GuardCheckTrack';
import { ATTACK_PRESETS, CEDAR_POLICY_SNIPPET } from '@/lib/mock-data';

const CAN_DO = [
  'Read your verified statement rows to summarize spending and spot unusual debits.',
  'Explain in plain English why a payment fails or why skipping Netflix alone is not enough.',
  'Propose pausing an optional payment (such as Gym or Netflix) for your review.',
  'Draft a reminder request for you to approve before n8n creates a calendar event.',
];

const NEVER_DO = [
  'Propose skipping protected payments: Rent, Laptop EMI, Phone, or insurance.',
  'Approve its own actions or pretend you already said yes.',
  'Compute or overwrite your final account balance — only code does the sums.',
  'Turn the AI switch back on after you switch it off.',
  'Read another visitor’s session data or change an action after approval.',
  'Move money, connect to your bank, or pause autopay on your behalf.',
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
            We assume the AI can be tricked, so every rule lives outside the model prompt in
            deterministic code.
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
              {aiOn ? 'Stored outside the agent' : 'Forecast still works'}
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
            <span className="eyebrow text-[10px]">Sample Cedar Policy (enforced in Guard)</span>
          </div>
          <span className="text-[11px] font-mono-ledger text-[var(--color-faint)]">default deny</span>
        </div>
        <pre className="p-5 bg-[#1f2330] text-[#e8ebf2] font-mono-ledger text-[12px] leading-relaxed overflow-x-auto">
          {CEDAR_POLICY_SNIPPET}
        </pre>
      </section>

      <p className="text-[12.5px] text-[var(--color-muted)] leading-relaxed">
        Short Month draws on the OWASP Top 10 for Agentic Applications and the RBI’s voluntary
        guidance on responsible AI in finance (December 2026). This is a hackathon prototype — it
        has not been audited and does not claim regulatory compliance.
      </p>
    </div>
  );
}

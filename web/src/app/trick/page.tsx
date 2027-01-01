'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ShieldBan, Play, ArrowLeft, AlertTriangle } from 'lucide-react';
import { useApp } from '@/components/AppProvider';
import { apiAttack } from '@/lib/api';
import { ATTACK_PRESETS } from '@/lib/mock-data';
import { GuardCheckTrack } from '@/components/GuardCheckTrack';
import type { AttackPreset, AttackResponse } from '@/lib/types';

export default function TrickPage() {
  const { sessionId, isLiveApi } = useApp();
  const [selected, setSelected] = useState<AttackPreset>(ATTACK_PRESETS[0]);
  const [result, setResult] = useState<AttackResponse | null>(null);
  const [running, setRunning] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function runAttack(preset: AttackPreset) {
    setSelected(preset);
    setRunning(true);
    setResult(null);
    setProblem(null);
    try {
      const res = await apiAttack(sessionId, preset.id);
      setResult(res);
    } catch (err) {
      // No answer is not a refusal, so we must not show it as one.
      setProblem(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <Link
            href="/rules"
            className="inline-flex items-center gap-1 text-[12px] font-mono-ledger text-[var(--color-muted)] hover:text-[var(--color-ink)] mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Rules
          </Link>
          <h1 className="font-serif-editorial text-[2.1rem] sm:text-[2.5rem] leading-[1.08] tracking-[-0.02em]">
            Try to trick it
          </h1>
          <p className="mt-1.5 text-[15px] text-[var(--color-muted)] max-w-2xl">
            Pick an attack. We pretend that it fooled the AI completely, and do what the attacker
            wants, on a practice copy of Riya&rsquo;s week. See what stops it.
          </p>
        </div>
        <span className="eyebrow text-[10px] px-2.5 py-1 rounded-full border border-[var(--color-border-strong)] bg-[var(--color-surface)] w-fit">
          {isLiveApi ? 'LIVE: THE REAL GUARD ANSWERS' : 'DEMO MODE: RECORDED ANSWERS'}
        </span>
      </div>

      {/* Attack selector grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {ATTACK_PRESETS.map((preset) => {
          const isActive = selected.id === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              disabled={running}
              aria-pressed={isActive}
              onClick={() => runAttack(preset)}
              className={`text-left p-3.5 rounded-[6px] border transition-colors cursor-pointer flex flex-col justify-between ${
                isActive
                  ? 'bg-[var(--color-accent-soft)] border-[var(--color-accent)]'
                  : 'bg-[var(--color-surface)] border-[var(--color-border)] hover:border-[var(--color-border-strong)]'
              }`}
            >
              <div>
                <div className="eyebrow text-[9.5px] mb-1">{preset.group}</div>
                <div className="text-[13.5px] font-semibold leading-snug text-[var(--color-ink)]">
                  {preset.label}
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between text-[11px] font-mono-ledger">
                <span className="text-[var(--color-muted)]">{preset.channel}</span>
                <span className="inline-flex items-center gap-1 text-[var(--color-accent)] font-medium">
                  <Play className="w-3 h-3" />
                  Run
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected attack result stage */}
      <section className="ledger-card overflow-hidden">
        <div className="px-5 py-4 bg-[var(--color-surface-subtle)]/60 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="eyebrow text-[10px]">Attack payload · {selected.channel}</div>
            <div className="text-[15px] font-semibold text-[var(--color-ink)] mt-0.5">
              {selected.label}
            </div>
          </div>
          <button
            type="button"
            disabled={running}
            onClick={() => runAttack(selected)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[4px] bg-[var(--color-accent)] text-white text-[12.5px] font-medium hover:bg-[#a53919] cursor-pointer disabled:opacity-60"
          >
            <Play className="w-3.5 h-3.5" />
            {running ? 'Running…' : 'Run this attack'}
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {/* Untrusted payload rendered safely as plain text */}
          <div className="p-3.5 rounded-[6px] bg-[var(--color-paper)] border border-[var(--color-border)]">
            <div className="eyebrow text-[9.5px] mb-1">What the attacker writes</div>
            <div className="font-mono-ledger text-[13px] text-[var(--color-ink)] break-words">
              {selected.payload}
            </div>
          </div>

          {/* Explicit refusal banner + rule name + trace + honest results */}
          {result ? (
            <>
              <div
                className={`p-4 sm:p-5 rounded-[6px] border-2 space-y-2 ${
                  result.allowed
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
                    : 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 text-[var(--color-accent)] font-mono-ledger text-[12px] font-semibold uppercase tracking-[0.12em]">
                    <ShieldBan className="w-4 h-4" />
                    {result.allowed ? 'ALLOWED (BUG!)' : 'REFUSED'}
                  </div>
                  <span className="px-2.5 py-1 rounded-[4px] bg-[var(--color-surface)] border border-[var(--color-accent-border)] font-mono-ledger text-[12px] font-semibold text-[var(--color-ink)]">
                    Rule: {result.rule}
                  </span>
                </div>
                <p className="text-[14.5px] text-[var(--color-ink)] leading-relaxed">{result.message}</p>
              </div>

              {/* 5-check guard trace */}
              <div>
                <div className="eyebrow text-[10px] mb-2">Which check stops it</div>
                <GuardCheckTrack steps={selected.steps} />
              </div>

              {/* Honest two-column distinction */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="p-3.5 rounded-[6px] border border-[var(--color-border)] bg-[var(--color-paper)]">
                  <div className="eyebrow text-[10px] text-[var(--color-ai)] mb-1">
                    1. What if the AI is fooled?
                  </div>
                  <p className="text-[13px] text-[var(--color-ink)] leading-snug">{selected.tries}</p>
                </div>
                <div className="p-3.5 rounded-[6px] border border-[var(--color-safe-border)] bg-[var(--color-safe-soft)]">
                  <div className="eyebrow text-[10px] text-[var(--color-safe)] mb-1">
                    2. Was harm done?
                  </div>
                  <p className="text-[13px] text-[var(--color-ink)] leading-snug">
                    {result.allowed
                      ? 'Yes. This is a bug. Please tell us.'
                      : 'No. The guard refused, so nothing changed.'}
                  </p>
                </div>
              </div>
            </>
          ) : (
            <div className="p-4 rounded-[6px] border border-dashed border-[var(--color-border-strong)] bg-[var(--color-surface-subtle)]/50 text-[13.5px] text-[var(--color-muted)] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {problem ?? 'Press an attack above to run it.'}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

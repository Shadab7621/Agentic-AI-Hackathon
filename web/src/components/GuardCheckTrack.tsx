'use client';

import React from 'react';
import { Check, X, Minus, ArrowRight } from 'lucide-react';
import type { GuardCheckStep } from '@/lib/types';

export function GuardCheckTrack({ steps }: { steps: GuardCheckStep[] }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 sm:gap-1.5 items-stretch">
      {steps.map((step, idx) => {
        const isPass = step.status === 'pass';
        const isFail = step.status === 'fail';
        return (
          <div key={step.name} className="relative flex flex-col sm:flex-row items-stretch gap-1.5">
            <div
              className={`flex-1 rounded-[6px] p-3 border text-left transition-colors ${
                isFail
                  ? 'bg-[var(--color-accent-soft)] border-[var(--color-accent)] text-[var(--color-accent)]'
                  : isPass
                  ? 'bg-[var(--color-surface)] border-[var(--color-border-strong)] text-[var(--color-ink)]'
                  : 'bg-[var(--color-surface-subtle)] border-dashed border-[var(--color-border-strong)] text-[var(--color-faint)]'
              }`}
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <span className="text-[10px] font-mono-ledger font-semibold uppercase tracking-[0.12em] flex items-center gap-1">
                  {isPass && <Check className="w-3 h-3 text-[var(--color-safe)]" />}
                  {isFail && <X className="w-3 h-3 text-[var(--color-accent)]" />}
                  {!isPass && !isFail && <Minus className="w-3 h-3" />}
                  {isPass ? 'PASS' : isFail ? 'FAIL' : 'NOT REACHED'}
                </span>
                <span className="text-[10px] font-mono-ledger opacity-60">{idx + 1}/5</span>
              </div>
              <div className="text-[13px] font-semibold leading-snug text-[var(--color-ink)]">
                {step.name}
              </div>
              <div className="text-[11px] text-[var(--color-muted)] leading-tight mt-0.5">
                {step.subtitle}
              </div>
              <div
                className={`mt-2 pt-1.5 border-t text-[11px] font-mono-ledger ${
                  isFail
                    ? 'border-[var(--color-accent-border)] text-[var(--color-accent)]'
                    : 'border-[var(--color-border)] text-[var(--color-muted)]'
                }`}
              >
                {step.detail}
              </div>
            </div>
            {idx < steps.length - 1 && (
              <div className="hidden sm:flex items-center justify-center text-[var(--color-faint)]">
                <ArrowRight className="w-3.5 h-3.5" />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

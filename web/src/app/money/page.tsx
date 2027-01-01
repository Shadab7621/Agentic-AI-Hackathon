'use client';

import React from 'react';
import { AlertCircle, Calculator, Repeat, Target } from 'lucide-react';
import { useApp } from '@/components/AppProvider';
import { formatInr, formatMonth, formatShortDate } from '@/lib/format';

export default function MoneyPage() {
  const { month, loading } = useApp();

  const totalLimit = month.categories.reduce((acc, c) => acc + c.limit_paise, 0);
  const totalSpent = month.categories.reduce((acc, c) => acc + c.spent_paise, 0);
  const totalLocked = month.categories.reduce((acc, c) => acc + c.locked_paise, 0);
  const totalFree = Math.max(0, totalLimit - totalSpent - totalLocked);

  if (loading) {
    return (
      <div className="ledger-card p-5" role="status" aria-busy="true">
        <p className="text-[15px] text-[var(--color-muted)]">Adding up your month…</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & monthly net */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="eyebrow mb-1">{formatMonth(month.month)}</div>
          <h1 className="font-serif-editorial text-[2.1rem] sm:text-[2.5rem] leading-[1.08] tracking-[-0.02em]">
            Where your money sits
          </h1>
        </div>
        <div className="flex gap-5">
          <div>
            <div className="eyebrow text-[10px]">Income</div>
            <div className="font-mono-ledger text-[1.25rem] font-medium text-[var(--color-safe)]">
              {formatInr(month.income_paise)}
            </div>
          </div>
          <div className="border-l border-[var(--color-border)] pl-5">
            <div className="eyebrow text-[10px]">Spent</div>
            <div className="font-mono-ledger text-[1.25rem] font-medium text-[var(--color-ink)]">
              {formatInr(month.spent_paise)}
            </div>
          </div>
        </div>
      </div>

      {/* Summary note */}
      <section className="ledger-card p-5 flex flex-col sm:flex-row sm:items-start gap-3">
        <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono-ledger font-medium border w-fit mt-0.5 bg-[var(--color-surface-subtle)] text-[var(--color-muted)] border-[var(--color-border)]">
          <Calculator className="w-3 h-3" />
          WRITTEN BY CODE
        </span>
        <p className="text-[14.5px] leading-relaxed text-[var(--color-ink)]">{month.summary}</p>
      </section>

      {/* Overall & per-category Budget Bar (Spent / Locked / Free) */}
      <section className="ledger-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-serif-editorial text-[1.45rem] leading-tight">
              Budget bar: spent, locked & free
            </h2>
            <p className="text-[13px] text-[var(--color-muted)]">
              Locked money is for bills that are coming up again. The limits are examples.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono-ledger text-[var(--color-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[var(--color-ink)]" />
              Spent {formatInr(totalSpent)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[2px] hatched-locked border border-[var(--color-border-strong)]" />
              Locked {formatInr(totalLocked)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[#cfe8da]" />
              Free {formatInr(totalFree)}
            </span>
          </div>
        </div>

        <div className="space-y-4">
          {month.categories.map((cat) => {
            const over = cat.spent_paise + cat.locked_paise > cat.limit_paise;
            const scaleMax = Math.max(cat.limit_paise, cat.spent_paise + cat.locked_paise, 1);
            const spentPct = Math.min(100, (cat.spent_paise / scaleMax) * 100);
            const lockedPct = Math.min(100 - spentPct, (cat.locked_paise / scaleMax) * 100);
            const freePaise = Math.max(0, cat.limit_paise - cat.spent_paise - cat.locked_paise);

            return (
              <div key={cat.name} className="space-y-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px]">
                  <span className="font-medium text-[var(--color-ink)] flex items-center gap-2">
                    {cat.name}
                    {over && (
                      <span className="text-[10px] font-mono-ledger uppercase px-1.5 py-0.5 rounded bg-[var(--color-accent-soft)] text-[var(--color-accent)] border border-[var(--color-accent-border)]">
                        Over by {formatInr(cat.spent_paise + cat.locked_paise - cat.limit_paise)}
                      </span>
                    )}
                  </span>
                  <span className="font-mono-ledger text-[12px] text-[var(--color-muted)]">
                    <span className="text-[var(--color-ink)]">{formatInr(cat.spent_paise)}</span> spent
                    {cat.locked_paise > 0 && ` · ${formatInr(cat.locked_paise)} locked`}
                    {!over && ` · ${formatInr(freePaise)} free`}
                    {' / '}
                    {formatInr(cat.limit_paise)}
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-[3px] overflow-hidden bg-[#dceee4] flex border border-[var(--color-border)]">
                  {spentPct > 0 && (
                    <div
                      className={`h-full transition-all ${
                        over ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-ink)]'
                      }`}
                      style={{ width: `${spentPct}%` }}
                    />
                  )}
                  {lockedPct > 0 && (
                    <div
                      className="h-full hatched-locked border-l border-white/50"
                      style={{ width: `${lockedPct}%` }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Unusual spending */}
      <section className="ledger-card p-5 sm:p-6 space-y-3 border-l-[4px] border-l-[var(--color-accent)]">
        <div className="flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-[var(--color-accent)]" />
          <h2 className="font-serif-editorial text-[1.45rem] leading-tight">Unusual spending</h2>
        </div>
        {month.unusual.length === 0 ? (
          <p className="text-[14px] text-[var(--color-muted)]">Nothing unusual spotted this month.</p>
        ) : (
          <div className="divide-y divide-[var(--color-border)]">
            {month.unusual.map((item, idx) => (
              <div key={idx} className="py-3 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono-ledger text-[11px] text-[var(--color-muted)]">
                      {formatShortDate(item.date)}
                    </span>
                    <span className="text-[14.5px] font-semibold text-[var(--color-ink)]">
                      {item.name}
                    </span>
                  </div>
                  <p className="mt-1 text-[13px] text-[var(--color-muted)]">{item.reason}</p>
                </div>
                <div className="font-mono-ledger text-[1.1rem] font-semibold text-[var(--color-accent)] shrink-0">
                  {formatInr(item.amount_paise)}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Subscriptions & Goals side by side */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Subscriptions */}
        <section className="ledger-card p-5 sm:p-6">
          <div className="flex items-center gap-2 mb-4">
            <Repeat className="w-4 h-4 text-[var(--color-muted)]" />
            <h2 className="font-serif-editorial text-[1.45rem] leading-tight">Subscriptions</h2>
          </div>
          <ul className="divide-y divide-[var(--color-border)]">
            {month.subscriptions.length === 0 && (
              <li className="py-2.5 text-[14px] text-[var(--color-muted)]">We found none in this month.</li>
            )}
            {month.subscriptions.map((sub, i) => (
              <li key={i} className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-[14px] text-[var(--color-ink)]">{sub.name}</span>
                <span className="font-mono-ledger text-[14px] font-medium text-[var(--color-ink)]">
                  {formatInr(sub.amount_paise)}
                  <span className="text-[11px] text-[var(--color-faint)]">/mo</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-3 pt-3 border-t border-[var(--color-border-strong)] flex items-center justify-between text-[13px] font-mono-ledger">
            <span className="text-[var(--color-muted)]">Monthly total</span>
            <span className="font-semibold text-[var(--color-ink)]">
              {formatInr(month.subscriptions.reduce((a, s) => a + s.amount_paise, 0))}
            </span>
          </div>
        </section>

        {/* Goals */}
        <section className="ledger-card p-5 sm:p-6">
          <div className="flex items-center gap-2 mb-4">
            <Target className="w-4 h-4 text-[var(--color-muted)]" />
            <h2 className="font-serif-editorial text-[1.45rem] leading-tight">Goals (example)</h2>
          </div>
          <div className="space-y-4">
            {month.goals.map((goal) => {
              const pct = Math.min(100, Math.round((goal.saved_paise / Math.max(goal.target_paise, 1)) * 100));
              return (
                <div key={goal.name} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[14px] font-medium text-[var(--color-ink)]">{goal.name}</span>
                    <span className="font-mono-ledger text-[12px] text-[var(--color-safe)]">{pct}%</span>
                  </div>
                  <div className="h-2 rounded-[3px] bg-[var(--color-surface-subtle)] border border-[var(--color-border)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--color-safe)] transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11.5px] font-mono-ledger text-[var(--color-muted)]">
                    <span>
                      {formatInr(goal.saved_paise)} of {formatInr(goal.target_paise)}
                    </span>
                    <span>Target {formatShortDate(goal.reach_by)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

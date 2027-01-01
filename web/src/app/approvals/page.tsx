'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  Power,
  AlertTriangle,
  Copy,
  Check,
  CalendarPlus,
} from 'lucide-react';
import { useApp } from '@/components/AppProvider';
import { namesOf } from '@/lib/forecast';
import { formatCountdown, formatInr, shortHash } from '@/lib/format';
import type { ProposedAction } from '@/lib/types';

export default function ApprovalsPage() {
  const {
    actions,
    forecast,
    aiOn,
    toggleAi,
    proposeAction,
    approveAction,
    rejectAction,
    confirmPausedAction,
  } = useApp();

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [feedback, setFeedback] = useState<{
    actionId: string;
    tone: 'safe' | 'accent';
    rule?: string;
    message: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  /** Runs one step at a time, and shows what went wrong. */
  async function doIt(actionId: string, step: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await step();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Something went wrong. Please try again.';
      if (actionId) setFeedback({ actionId, tone: 'accent', message });
      else setProblem(message);
    } finally {
      setBusy(false);
    }
  }

  const fix = forecast.fixes[0];
  const handleQuickProposal = () =>
    doIt('', async () => {
      if (fix) await proposeAction(fix.skip, `Pause ${namesOf(forecast, fix.skip)} once`, fix.left_paise);
    });

  const handleApprove = (action: ProposedAction, hashToSubmit: string) =>
    doIt(action.id, async () => {
      const res = await approveAction(action, hashToSubmit);
      setFeedback(
        res.status === 'approved'
          ? {
              actionId: action.id,
              tone: 'safe',
              message: 'Approved. Now pause it in your UPI app, then tap “It’s paused in my UPI app” below.',
            }
          : {
              actionId: action.id,
              tone: 'accent',
              rule: res.rule ?? 'Refused',
              message: res.message ?? 'The guard refused this.',
            },
      );
    });

  const handleReject = (action: ProposedAction) =>
    doIt(action.id, async () => {
      await rejectAction(action.id);
      setFeedback({ actionId: action.id, tone: 'accent', message: 'You said no. Nothing changes.' });
    });

  const handleConfirm = (action: ProposedAction) =>
    doIt(action.id, async () => {
      await confirmPausedAction(action.id);
      setFeedback({
        actionId: action.id,
        tone: 'safe',
        message: 'Done. Your forecast now leaves out this payment.',
      });
    });

  /** What a reminder tool such as n8n would receive after approval. */
  const jobFor = (action: ProposedAction) => ({
    action_id: action.id,
    type: 'calendar_reminder',
    title: `${action.title} in your UPI app`,
    date: forecast.as_of,
  });

  async function copyN8nJob(action: ProposedAction) {
    try {
      await navigator.clipboard.writeText(JSON.stringify(jobFor(action), null, 2));
      setCopiedId(action.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore clipboard errors in restricted browsers
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="eyebrow mb-1">Human approval gate</div>
          <h1 className="font-serif-editorial text-[2.1rem] sm:text-[2.5rem] leading-[1.08] tracking-[-0.02em]">
            Approve one exact step
          </h1>
          <p className="mt-1.5 text-[15px] text-[var(--color-muted)] max-w-2xl">
            Your yes counts for one exact plan, for 30 minutes, and only once. Close Call prepares
            the plan. You pause the payment yourself in your UPI app.
          </p>
        </div>

        {/* Dedicated AI on/off switch card */}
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
              {aiOn ? 'Tap to turn AI off' : 'Rules & approval still work'}
            </div>
          </div>
        </button>
      </div>

      {/* Empty state */}
      {actions.length === 0 ? (
        <section className="ledger-card p-6 sm:p-8 text-center space-y-4">
          <ShieldCheck className="w-8 h-8 mx-auto text-[var(--color-muted)]" strokeWidth={1.5} />
          <div>
            <h2 className="font-serif-editorial text-[1.5rem]">No plans yet</h2>
            <p className="text-[14px] text-[var(--color-muted)] max-w-md mx-auto mt-1">
              {fix ? 'Choose a fix on the Plan page, or prepare the smallest one here.' : 'Nothing needs your approval.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {fix && (
              <button
                type="button"
                disabled={busy}
                onClick={handleQuickProposal}
                className="px-4 py-2.5 rounded-[4px] bg-[var(--color-ink)] text-white text-[13px] font-medium hover:bg-[#1f2330] cursor-pointer disabled:opacity-60"
              >
                {busy ? 'Preparing…' : `Prepare “Pause ${namesOf(forecast, fix.skip)} once”`}
              </button>
            )}
            <Link
              href="/"
              className="px-4 py-2.5 rounded-[4px] border border-[var(--color-border-strong)] text-[13px] font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-subtle)]"
            >
              Back to Plan
            </Link>
          </div>
          {problem && (
            <p role="alert" className="text-[13px] text-[var(--color-accent)]">
              {problem}
            </p>
          )}
        </section>
      ) : (
        <div className="space-y-5">
          {actions.map((action) => {
            const countdown = formatCountdown(action.expires_at, nowMs);
            const tooOld = action.status === 'pending' && countdown.expired;
            const isApproved = action.status === 'approved' || action.status === 'collected';
            const actionFeedback = feedback?.actionId === action.id ? feedback : null;

            return (
              <article key={action.id} className="ledger-card overflow-hidden">
                {/* Receipt header */}
                <div className="px-5 py-4 bg-[var(--color-surface-subtle)]/50 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="eyebrow text-[10px]">Plan {action.id.slice(0, 8)}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-mono-ledger font-semibold uppercase border ${
                        action.status === 'pending' && !tooOld
                          ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent)] border-[var(--color-accent-border)]'
                          : isApproved || action.status === 'confirmed'
                          ? 'bg-[var(--color-safe-soft)] text-[var(--color-safe)] border-[var(--color-safe-border)]'
                          : 'bg-[var(--color-surface-subtle)] text-[var(--color-muted)] border-[var(--color-border-strong)]'
                      }`}
                    >
                      {tooOld ? 'too old' : action.status === 'collected' ? 'approved' : action.status}
                    </span>
                  </div>
                  {action.status === 'pending' && (
                    <div className="flex items-center gap-1.5 text-[12px] font-mono-ledger text-[var(--color-muted)]">
                      <Clock className="w-3.5 h-3.5" />
                      <span>{tooOld ? 'Expired' : `Expires in ${countdown.label}`}</span>
                    </div>
                  )}
                </div>

                {/* Exact action body */}
                <div className="p-5 sm:p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div>
                      <h2 className="font-serif-editorial text-[1.65rem] leading-tight text-[var(--color-ink)]">
                        {action.title}
                      </h2>
                      <p className="mt-1 text-[14px] text-[var(--color-muted)]">
                        Pause it in your UPI app. Our app cannot pause or move money for you.
                      </p>
                    </div>
                    <div className="text-left sm:text-right shrink-0">
                      <div className="eyebrow text-[10px]">Lowest balance</div>
                      <div className="font-mono-ledger text-[1.35rem] font-semibold text-[var(--color-safe)]">
                        {formatInr(action.left_paise)} left
                      </div>
                      <div className="text-[11.5px] font-mono-ledger text-[var(--color-muted)]">
                        after every coming payment
                      </div>
                    </div>
                  </div>

                  {/* Metadata strip */}
                  <div className="receipt-divider pt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12px]">
                    <div>
                      <div className="eyebrow text-[10px]">Payments paused</div>
                      <div className="mt-1 font-mono-ledger text-[var(--color-ink)]">
                        {action.title.replace(/^Pause | once$/g, '')}
                      </div>
                    </div>
                    <div>
                      <div className="eyebrow text-[10px]">Code for this exact plan</div>
                      <div
                        className="mt-1 font-mono-ledger text-[var(--color-ink)]"
                        title={action.hash}
                      >
                        {shortHash(action.hash)}
                      </div>
                    </div>
                    <div>
                      <div className="eyebrow text-[10px]">Rules checked</div>
                      <div className="mt-1 font-mono-ledger text-[var(--color-safe)]">
                        Not protected · enough money
                      </div>
                    </div>
                  </div>

                  {/* Inline feedback */}
                  {actionFeedback && (
                    <div
                      className={`p-3.5 rounded-[6px] border text-[13px] flex items-start gap-2.5 ${
                        actionFeedback.tone === 'safe'
                          ? 'bg-[var(--color-safe-soft)] border-[var(--color-safe-border)] text-[var(--color-safe)]'
                          : 'bg-[var(--color-accent-soft)] border-[var(--color-accent-border)] text-[var(--color-accent)]'
                      }`}
                    >
                      {actionFeedback.tone === 'safe' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      )}
                      <div>
                        {actionFeedback.rule && (
                          <div className="font-mono-ledger text-[10.5px] uppercase tracking-[0.12em] font-semibold mb-0.5">
                            Rule: {actionFeedback.rule}
                          </div>
                        )}
                        <p className="text-[var(--color-ink)]">{actionFeedback.message}</p>
                      </div>
                    </div>
                  )}

                  {/* Controls */}
                  {tooOld && (
                    <p className="text-[13.5px] text-[var(--color-muted)]">
                      This plan is more than 30 minutes old, so it cannot be approved.{' '}
                      <Link href="/" className="underline underline-offset-4 text-[var(--color-ink)]">
                        Make a new one
                      </Link>
                    </p>
                  )}

                  {action.status === 'pending' && !tooOld && (
                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleApprove(action, action.hash)}
                        className="disabled:opacity-60 inline-flex items-center gap-1.5 px-5 py-2.5 rounded-[4px] bg-[var(--color-safe)] text-white text-[13.5px] font-medium hover:bg-[#18593b] cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Yes, approve this exact step
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReject(action)}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-[4px] border border-[var(--color-border-strong)] text-[13.5px] font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-subtle)] cursor-pointer"
                      >
                        <XCircle className="w-4 h-4" />
                        No, reject
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApprove(action, 'tampered_hash_deadbeef')}
                        className="ml-auto text-[11.5px] font-mono-ledger text-[var(--color-accent)] hover:underline underline-offset-4 cursor-pointer"
                      >
                        Try a changed plan →
                      </button>
                    </div>
                  )}

                  {isApproved && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleConfirm(action)}
                          className="disabled:opacity-60 inline-flex items-center gap-1.5 px-5 py-2.5 rounded-[4px] bg-[var(--color-ink)] text-white text-[13.5px] font-medium hover:bg-[#1f2330] cursor-pointer"
                        >
                          <Check className="w-4 h-4" />
                          It’s paused in my UPI app
                        </button>
                        <button
                          type="button"
                          onClick={() => handleApprove(action, action.hash)}
                          className="text-[11.5px] font-mono-ledger text-[var(--color-accent)] hover:underline underline-offset-4 cursor-pointer"
                        >
                          Try approving twice →
                        </button>
                      </div>

                      {/* n8n calendar job handoff preview */}
                      <div className="rounded-[6px] border border-[var(--color-border)] bg-[var(--color-paper)] p-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 eyebrow text-[10px]">
                            <CalendarPlus className="w-3.5 h-3.5" />
                            What a reminder tool would receive
                          </span>
                          <button
                            type="button"
                            onClick={() => copyN8nJob(action)}
                            className="inline-flex items-center gap-1 text-[11px] font-mono-ledger text-[var(--color-muted)] hover:text-[var(--color-ink)] cursor-pointer"
                          >
                            {copiedId === action.id ? (
                              <>
                                <Check className="w-3 h-3 text-[var(--color-safe)]" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                Copy JSON
                              </>
                            )}
                          </button>
                        </div>
                        <pre className="text-[11.5px] font-mono-ledger text-[var(--color-ink)] overflow-x-auto">
                          {JSON.stringify(jobFor(action), null, 2)}
                        </pre>
                      </div>
                    </div>
                  )}

                  {action.status === 'confirmed' && (
                    <div className="flex items-center justify-between flex-wrap gap-2 text-[13px] font-mono-ledger text-[var(--color-safe)]">
                      <span>✓ Finished. This plan cannot be used again.</span>
                      <Link href="/" className="underline underline-offset-4 text-[var(--color-ink)]">
                        See the new forecast →
                      </Link>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

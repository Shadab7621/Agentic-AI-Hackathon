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
  const [creatingDemo, setCreatingDemo] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  async function handleQuickProposal() {
    setCreatingDemo(true);
    try {
      const fix = forecast.fixes[0];
      if (!fix) return;
      const names = fix.skip
        .map((id) => forecast.payments.find((p) => p.id === id)?.name ?? id)
        .join(' + ');
      await proposeAction(fix.skip, `Pause ${names} once in your UPI app`, fix.left_paise);
    } finally {
      setCreatingDemo(false);
    }
  }

  async function handleApprove(action: ProposedAction, hashToSubmit: string) {
    const res = await approveAction(action, hashToSubmit);
    if (res.status === 'approved') {
      setFeedback({
        actionId: action.id,
        tone: 'safe',
        message:
          'Approved once. Now pause it in your UPI app and tap “It’s paused” below to close the receipt.',
      });
    } else {
      setFeedback({
        actionId: action.id,
        tone: 'accent',
        rule: res.rule ?? 'Refused',
        message: res.message ?? 'The guard refused this approval request.',
      });
    }
  }

  async function handleReject(action: ProposedAction) {
    await rejectAction(action.id);
    setFeedback({
      actionId: action.id,
      tone: 'accent',
      message: 'Rejected. No reminder will be sent and your forecast stays unchanged.',
    });
  }

  async function handleConfirm(action: ProposedAction) {
    await confirmPausedAction(action.id);
    setFeedback({
      actionId: action.id,
      tone: 'safe',
      message: 'Receipt sealed: marked confirmed after Riya paused the autopay in her UPI app.',
    });
  }

  async function copyN8nJob(action: ProposedAction) {
    const job = action.n8n_job ?? {
      action_id: action.id,
      type: 'calendar_reminder',
      title: action.title,
      date: '2027-01-02',
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(job, null, 2));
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
            Every approval matches a SHA-256 hash, expires after 30 minutes, and works only once.
            Short Month prepares the reminder — you pause it in your UPI app.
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
            <h2 className="font-serif-editorial text-[1.5rem]">No pending approvals right now</h2>
            <p className="text-[14px] text-[var(--color-muted)] max-w-md mx-auto mt-1">
              Choose a fix on the Plan page, or load the smallest recommended fix right here to
              inspect the approval receipt.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {forecast.fixes[0] && (
              <button
                type="button"
                disabled={creatingDemo}
                onClick={handleQuickProposal}
                className="px-4 py-2.5 rounded-[4px] bg-[var(--color-ink)] text-white text-[13px] font-medium hover:bg-[#1f2330] cursor-pointer disabled:opacity-60"
              >
                {creatingDemo ? 'Preparing…' : 'Prepare “Pause Gym once”'}
              </button>
            )}
            <Link
              href="/"
              className="px-4 py-2.5 rounded-[4px] border border-[var(--color-border-strong)] text-[13px] font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-subtle)]"
            >
              Back to Plan
            </Link>
          </div>
        </section>
      ) : (
        <div className="space-y-5">
          {actions.map((action) => {
            const countdown = formatCountdown(action.expires_at, nowMs);
            const actionFeedback = feedback?.actionId === action.id ? feedback : null;
            const n8nJob = action.n8n_job ?? {
              action_id: action.id,
              type: 'calendar_reminder',
              title: action.title,
              date: '2027-01-02',
            };

            return (
              <article key={action.id} className="ledger-card overflow-hidden">
                {/* Receipt header */}
                <div className="px-5 py-4 bg-[var(--color-surface-subtle)]/50 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="eyebrow text-[10px]">Receipt #{action.id}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-mono-ledger font-semibold uppercase border ${
                        action.status === 'pending'
                          ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent)] border-[var(--color-accent-border)]'
                          : action.status === 'approved' || action.status === 'confirmed'
                          ? 'bg-[var(--color-safe-soft)] text-[var(--color-safe)] border-[var(--color-safe-border)]'
                          : 'bg-[var(--color-surface-subtle)] text-[var(--color-muted)] border-[var(--color-border-strong)]'
                      }`}
                    >
                      {action.status}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[12px] font-mono-ledger text-[var(--color-muted)]">
                    <Clock className="w-3.5 h-3.5" />
                    <span>{countdown.expired ? 'Expired' : `Expires in ${countdown.label}`}</span>
                  </div>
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
                      <div className="eyebrow text-[10px]">Projected balance</div>
                      <div className="font-mono-ledger text-[1.35rem] font-semibold text-[var(--color-safe)]">
                        {formatInr(action.left_paise)} left
                      </div>
                      <div className="text-[11.5px] font-mono-ledger text-[var(--color-muted)]">
                        on 7 Jan after all bills
                      </div>
                    </div>
                  </div>

                  {/* Metadata strip */}
                  <div className="receipt-divider pt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12px]">
                    <div>
                      <div className="eyebrow text-[10px]">Payments paused</div>
                      <div className="mt-1 font-mono-ledger text-[var(--color-ink)]">
                        {action.skip.join(', ')} (optional only)
                      </div>
                    </div>
                    <div>
                      <div className="eyebrow text-[10px]">Exact SHA-256 hash</div>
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
                        {(action.rules_checked ?? ['Protected payments', 'Single-use']).join(' · ')}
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
                  {action.status === 'pending' && (
                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => handleApprove(action, action.hash)}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-[4px] bg-[var(--color-safe)] text-white text-[13.5px] font-medium hover:bg-[#18593b] cursor-pointer"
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
                        Test tampered hash →
                      </button>
                    </div>
                  )}

                  {action.status === 'approved' && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => handleConfirm(action)}
                          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-[4px] bg-[var(--color-ink)] text-white text-[13.5px] font-medium hover:bg-[#1f2330] cursor-pointer"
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
                            n8n Reminder Job Payload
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
                          {JSON.stringify(n8nJob, null, 2)}
                        </pre>
                      </div>
                    </div>
                  )}

                  {action.status === 'confirmed' && (
                    <div className="flex items-center justify-between flex-wrap gap-2 text-[13px] font-mono-ledger text-[var(--color-safe)]">
                      <span>✓ Closed & recorded in audit log (single-use consumed)</span>
                      <Link href="/" className="underline underline-offset-4 text-[var(--color-ink)]">
                        View updated plan →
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

'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Lock,
  Sparkles,
  RotateCcw,
  Send,
} from 'lucide-react';
import { useApp } from '@/components/AppProvider';
import { namesOf, previewForecast as makePreview } from '@/lib/forecast';
import { formatFullDate, formatInr, formatShortDate } from '@/lib/format';

export default function PlanPage() {
  const router = useRouter();
  const {
    forecast: baseForecast,
    activeFixSkip,
    setActiveFixSkip,
    proposeAction,
    ask,
    aiOn,
    isLiveApi,
    loading,
    startOver,
  } = useApp();

  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<{ text: string; fromAi: boolean; hasPlan: boolean } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [creating, setCreating] = useState(false);

  // Recompute live timeline preview whenever Riya toggles a fix
  const previewForecast = useMemo(
    () => makePreview(baseForecast, activeFixSkip),
    [baseForecast, activeFixSkip],
  );

  const firstFailPayment = baseForecast.first_failure
    ? baseForecast.payments.find((p) => p.id === baseForecast.first_failure?.payment_id)
    : null;

  const payments = previewForecast.payments;
  const lastDate = payments.length > 0 ? formatShortDate(payments[payments.length - 1].date) : '';
  const lockedNames = baseForecast.payments.filter((p) => p.level === 'protected').map((p) => p.name);
  const foundNone = payments.length === 0;
  const nothingFails = previewForecast.total_short_paise === 0;
  // A green "safe" needs data that adds up. Otherwise we say that we are not sure.
  const isSure = previewForecast.data_check.result === 'ok';
  const isPreviewSafe = nothingFails && isSure && !foundNone;
  const endingBalance =
    previewForecast.payments[previewForecast.payments.length - 1]?.balance_after_paise ??
    previewForecast.balance_paise;

  async function handleStartApproval(skip: string[], leftPaise: number) {
    setCreating(true);
    setProblem(null);
    try {
      await proposeAction(skip, `Pause ${namesOf(baseForecast, skip)} once`, leftPaise);
      router.push('/approvals');
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setCreating(false);
    }
  }

  async function handleAsk(e: React.FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (!q || asking) return;
    setAsking(true);
    setAnswer(null);
    try {
      const res = await ask(q);
      setAnswer({ text: res.answer, fromAi: isLiveApi && aiOn, hasPlan: res.plan !== null });
    } catch (err) {
      const why = err instanceof Error ? err.message : 'Something went wrong.';
      setAnswer({ text: `${why} The forecast and the fix above still work.`, fromAi: false, hasPlan: false });
    } finally {
      setAsking(false);
    }
  }

  if (loading) {
    return (
      <div className="ledger-card p-5 sm:p-7" role="status" aria-busy="true">
        <p className="text-[15px] text-[var(--color-muted)]">Working out your week…</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top 10-second Verdict Sheet */}
      <section
        className={`ledger-card p-5 sm:p-7 border-l-[4px] ${
          isPreviewSafe
            ? 'border-l-[var(--color-safe)]'
            : nothingFails
            ? 'border-l-[var(--color-border-strong)]'
            : 'border-l-[var(--color-accent)]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="eyebrow">
              As of {formatFullDate(baseForecast.as_of)} · Balance{' '}
              <span className="text-[var(--color-ink)] font-semibold">
                {formatInr(baseForecast.balance_paise)}
              </span>
            </span>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono-ledger font-medium border ${
              baseForecast.data_check.result === 'ok'
                ? 'bg-[var(--color-safe-soft)] text-[var(--color-safe)] border-[var(--color-safe-border)]'
                : baseForecast.data_check.result === 'gap'
                ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent)] border-[var(--color-accent-border)]'
                : 'bg-[var(--color-surface-subtle)] text-[var(--color-muted)] border-[var(--color-border)]'
            }`}
          >
            {baseForecast.data_check.result === 'ok' ? (
              <CheckCircle2 className="w-3 h-3" />
            ) : (
              <AlertTriangle className="w-3 h-3" />
            )}
            <span>
              DATA CHECK:{' '}
              {baseForecast.data_check.result === 'ok'
                ? 'OK · ₹0 GAP'
                : baseForecast.data_check.result === 'gap'
                ? `GAP ${formatInr(Math.abs(baseForecast.data_check.gap_paise))}`
                : 'NOT CHECKED'}
            </span>
          </span>
        </div>

        {/* Plain 10-second headline */}
        {nothingFails ? (
          <>
            <h1 className="font-serif-editorial text-[2rem] sm:text-[2.65rem] leading-[1.06] tracking-[-0.02em] text-[var(--color-ink)] max-w-2xl">
              {activeFixSkip.length > 0 ? (
                <>
                  Every bill clears if you pause{' '}
                  <em className="text-[var(--color-safe)]">
                    {namesOf(baseForecast, activeFixSkip)}
                  </em>{' '}
                  once.
                </>
              ) : payments.length === 0 ? (
                <>We found no monthly payments in the next 14 days.</>
              ) : isSure ? (
                <>All your coming payments go through.</>
              ) : (
                <>Nothing looks like it will fail, but we are not sure.</>
              )}
            </h1>
            <p className="mt-2 text-[15px] text-[var(--color-muted)] max-w-xl">
              {payments.length > 0 && (
                <>
                  After {payments[payments.length - 1].name} on {lastDate}, you have{' '}
                  <span className="font-mono-ledger font-medium text-[var(--color-safe)]">
                    {formatInr(endingBalance)}
                  </span>{' '}
                  left in this account.{' '}
                </>
              )}
              {payments.length === 0 &&
                'We need the same payment in three months in a row to know that it is monthly. '}
              {baseForecast.data_check.result === 'gap' &&
                `The file does not add up: ${formatInr(Math.abs(baseForecast.data_check.gap_paise))} is missing, so a payment may be too. `}
              {baseForecast.data_check.result === 'not_checked' &&
                'We had no opening and closing balance, so we could not check that every payment is here. '}
              {activeFixSkip.length > 0 && 'Pause it in your UPI app — Close Call cannot touch your bank.'}
            </p>
          </>
        ) : (
          <>
            <h1 className="font-serif-editorial text-[2rem] sm:text-[2.65rem] leading-[1.06] tracking-[-0.02em] text-[var(--color-ink)] max-w-2xl">
              {firstFailPayment ? (
                <>
                  <em className="text-[var(--color-accent)]">{firstFailPayment.name}</em> fails on{' '}
                  {formatShortDate(baseForecast.first_failure!.date)} unless you act.
                </>
              ) : (
                <>A payment is at risk this week.</>
              )}
            </h1>
            <p className="mt-2 text-[15px] text-[var(--color-muted)] max-w-2xl">
              If nothing changes, you run short by{' '}
              <span className="font-mono-ledger font-semibold text-[var(--color-accent)]">
                {formatInr(baseForecast.total_short_paise)}
              </span>{' '}
              across upcoming automatic payments.{' '}
              <strong className="font-medium text-[var(--color-ink)]">
                Bounce and late charges could add about {formatInr(baseForecast.possible_charges_paise)}.
              </strong>{' '}
              That is an example. Your bank sets the real price.
            </p>
          </>
        )}

        {/* 3 tight KPI tiles */}
        <div className="mt-5 grid grid-cols-3 gap-2 sm:gap-3 pt-4 border-t border-[var(--color-border)]">
          <div>
            <div className="eyebrow text-[10px]">
              {nothingFails ? (lastDate ? `Left on ${lastDate}` : 'Balance') : 'First failure'}
            </div>
            <div
              className={`mt-1 font-mono-ledger text-[1.15rem] sm:text-[1.45rem] font-medium tracking-[-0.03em] ${
                foundNone
                  ? 'text-[var(--color-ink)]'
                  : nothingFails
                  ? 'text-[var(--color-safe)]'
                  : 'text-[var(--color-accent)]'
              }`}
            >
              {nothingFails
                ? formatInr(endingBalance)
                : baseForecast.first_failure
                ? formatShortDate(baseForecast.first_failure.date)
                : '—'}
            </div>
            <div className="text-[11px] sm:text-[12px] text-[var(--color-muted)]">
              {foundNone
                ? 'today'
                : nothingFails
                ? activeFixSkip.length > 0
                  ? 'with this fix'
                  : 'after all payments'
                : firstFailPayment
                ? `${firstFailPayment.name} (${formatInr(baseForecast.first_failure!.short_paise)} short)`
                : ''}
            </div>
          </div>

          <div className="border-l border-[var(--color-border)] pl-3">
            <div className="eyebrow text-[10px]">Total short</div>
            <div className="mt-1 font-mono-ledger text-[1.15rem] sm:text-[1.45rem] font-medium tracking-[-0.03em] text-[var(--color-ink)]">
              {foundNone ? '—' : formatInr(previewForecast.total_short_paise)}
            </div>
            <div className="text-[11px] sm:text-[12px] text-[var(--color-muted)]">
              {foundNone ? 'not known' : nothingFails ? 'covered' : `by ${lastDate}`}
            </div>
          </div>

          <div className="border-l border-[var(--color-border)] pl-3">
            <div className="eyebrow text-[10px]">Possible charges</div>
            <div className="mt-1 font-mono-ledger text-[1.15rem] sm:text-[1.45rem] font-medium tracking-[-0.03em] text-[var(--color-ink)]">
              {previewForecast.possible_charges_paise > 0
                ? `~${formatInr(previewForecast.possible_charges_paise)}`
                : foundNone
                ? '—'
                : '₹0'}
            </div>
            <div className="text-[11px] sm:text-[12px] text-[var(--color-muted)]">
              {previewForecast.possible_charges_paise > 0
                ? 'example, not your bank’s price'
                : foundNone
                ? 'not known'
                : 'none expected'}
            </div>
          </div>
        </div>
      </section>

      {/* Smallest Fix Picker */}
      {baseForecast.fixes.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-serif-editorial text-[1.5rem] leading-tight">
                Smallest step that prevents it
              </h2>
              <p className="text-[13px] text-[var(--color-muted)]">
                Worked out by code, never by the AI.
                {lockedNames.length > 0 && ` We never suggest skipping ${lockedNames.join(', ')}.`}
              </p>
            </div>
            {activeFixSkip.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveFixSkip([])}
                className="inline-flex items-center gap-1 text-[12px] font-mono-ledger text-[var(--color-muted)] hover:text-[var(--color-ink)] cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {baseForecast.fixes.map((fix) => {
              const isSelected =
                activeFixSkip.length === fix.skip.length &&
                fix.skip.every((id) => activeFixSkip.includes(id));
              const isSmallest = fix.type === 'just_enough';
              const names = namesOf(baseForecast, fix.skip);
              const before = baseForecast.payments.find((p) => fix.skip.includes(p.id))?.date;

              return (
                <div
                  key={fix.type}
                  className={`ledger-card p-4 flex flex-col justify-between transition-colors ${
                    isSelected
                      ? 'border-[var(--color-safe)] bg-[var(--color-safe-soft)]/50'
                      : 'hover:border-[var(--color-border-strong)]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span
                        className={`eyebrow text-[10px] px-2 py-0.5 rounded-full border ${
                          isSmallest
                            ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent)] border-[var(--color-accent-border)]'
                            : 'bg-[var(--color-surface-subtle)] text-[var(--color-muted)] border-[var(--color-border)]'
                        }`}
                      >
                        {isSmallest ? 'Smallest fix' : 'Safer buffer'}
                      </span>
                      <span className="font-mono-ledger text-[13px] font-semibold text-[var(--color-safe)]">
                        {formatInr(fix.left_paise)} left
                      </span>
                    </div>
                    <div className="text-[16px] font-semibold text-[var(--color-ink)]">
                      Pause {names} once
                    </div>
                    <p className="mt-1 text-[13px] text-[var(--color-muted)] leading-snug">
                      Pause it in your UPI app{before && ` before ${formatShortDate(before)}`}.
                      {isSmallest
                        ? ' No smaller change stops every failure.'
                        : ` This keeps at least ${formatInr(baseForecast.cushion_paise)} in your account.`}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveFixSkip(fix.skip)}
                      className={`px-3 py-2 rounded-[4px] text-[12px] font-medium border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--color-surface)] border-[var(--color-safe)] text-[var(--color-safe)]'
                          : 'bg-[var(--color-surface)] border-[var(--color-border-strong)] text-[var(--color-ink)] hover:bg-[var(--color-surface-subtle)]'
                      }`}
                    >
                      {isSelected ? 'Previewing' : 'Preview'}
                    </button>
                    <button
                      type="button"
                      disabled={creating}
                      onClick={() => handleStartApproval(fix.skip, fix.left_paise)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[4px] text-[12px] font-medium bg-[var(--color-ink)] text-white hover:bg-[#1f2330] transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <span>Review & approve</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Alternative: add money */}
            {baseForecast.add_money && (
              <div className="ledger-card p-4 flex flex-col justify-between bg-[var(--color-surface)]">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="eyebrow text-[10px] px-2 py-0.5 rounded-full border bg-[var(--color-surface-subtle)] text-[var(--color-muted)] border-[var(--color-border)]">
                      No pauses
                    </span>
                    <span className="font-mono-ledger text-[13px] font-medium text-[var(--color-ink)]">
                      by {formatShortDate(baseForecast.add_money.by)}
                    </span>
                  </div>
                  <div className="text-[16px] font-semibold text-[var(--color-ink)]">
                    Add {formatInr(baseForecast.add_money.amount_paise)}
                  </div>
                  <p className="mt-1 text-[13px] text-[var(--color-muted)] leading-snug">
                    Keep the money in this account so every scheduled debit clears automatically.
                  </p>
                </div>
                <div className="mt-4 pt-3 border-t border-[var(--color-border)] text-[12px] font-mono-ledger text-[var(--color-faint)]">
                  Keep the money in this account
                </div>
              </div>
            )}
          </div>
          {problem && (
            <p role="alert" className="text-[13px] text-[var(--color-accent)]">
              {problem}
            </p>
          )}
        </section>
      )}

      {/* Payment-by-payment ledger timeline */}
      <section className="ledger-card overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-serif-editorial text-[1.4rem] leading-tight">
              Next 14 days of automatic payments
            </h2>
            <p className="text-[12px] text-[var(--color-muted)]">
              {activeFixSkip.length > 0
                ? `Previewing with ${namesOf(baseForecast, activeFixSkip)} paused once.`
                : foundNone
                ? 'None found yet. Upload a file that covers at least three months.'
                : 'Showing exact balance after each debit if nothing changes.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-4">
            <button
              type="button"
              onClick={() => void startOver()}
              className="text-[12px] font-mono-ledger text-[var(--color-muted)] hover:text-[var(--color-ink)] underline underline-offset-4 cursor-pointer"
            >
              Start over
            </button>
            <Link
              href="/upload"
              className="text-[12px] font-mono-ledger text-[var(--color-muted)] hover:text-[var(--color-ink)] underline underline-offset-4"
            >
              Upload a bank file →
            </Link>
          </div>
        </div>

        {!foundNone && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface-subtle)]/60">
                  <th className="py-2.5 pl-4 sm:pl-6 pr-2 eyebrow text-[10px]">Date</th>
                  <th className="py-2.5 px-2 eyebrow text-[10px]">Payment</th>
                  <th className="py-2.5 px-2 eyebrow text-[10px] hidden sm:table-cell">Rule</th>
                  <th className="py-2.5 px-2 eyebrow text-[10px] text-right">Amount</th>
                  <th className="py-2.5 pl-2 pr-4 sm:pr-6 eyebrow text-[10px] text-right">Balance after</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {previewForecast.payments.map((p) => {
                  const isSkipped = activeFixSkip.includes(p.id);
                  return (
                    <tr
                      key={p.id}
                      className={`transition-colors ${
                        p.fails
                          ? 'bg-[var(--color-accent-soft)]'
                          : isSkipped
                          ? 'bg-[var(--color-surface-subtle)]/70'
                          : 'bg-[var(--color-surface)]'
                      }`}
                    >
                      <td className="py-3.5 pl-4 sm:pl-6 pr-2 font-mono-ledger text-[13px] text-[var(--color-muted)] whitespace-nowrap">
                        {formatShortDate(p.date)}
                      </td>
                      <td className="py-3.5 px-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[14px] font-medium ${
                              isSkipped
                                ? 'line-through text-[var(--color-faint)]'
                                : 'text-[var(--color-ink)]'
                            }`}
                          >
                            {p.name}
                          </span>
                          {p.level === 'protected' && (
                            <Lock
                              className="w-3 h-3 text-[var(--color-muted)] sm:hidden shrink-0"
                              aria-label="Protected payment"
                            />
                          )}
                        </div>
                        {isSkipped && (
                          <div className="text-[11px] font-mono-ledger text-[var(--color-safe)]">
                            paused once (preview)
                          </div>
                        )}
                        {p.fails && (
                          <div className="text-[11px] font-mono-ledger font-semibold text-[var(--color-accent)]">
                            would bounce
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-2 hidden sm:table-cell">
                        {p.level === 'protected' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono-ledger bg-[var(--color-surface-subtle)] text-[var(--color-ink)] border border-[var(--color-border)]">
                            <Lock className="w-2.5 h-2.5" />
                            Protected
                          </span>
                        ) : p.level === 'important' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-mono-ledger text-[var(--color-ink)] border border-[var(--color-border-strong)]">
                            Important
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-mono-ledger text-[var(--color-muted)] border border-[var(--color-border)]">
                            Optional
                          </span>
                        )}
                      </td>
                      <td
                        className={`py-3.5 px-2 text-right font-mono-ledger text-[14px] whitespace-nowrap ${
                          isSkipped ? 'line-through text-[var(--color-faint)]' : 'text-[var(--color-ink)]'
                        }`}
                      >
                        {formatInr(p.amount_paise)}
                      </td>
                      <td
                        className={`py-3.5 pl-2 pr-4 sm:pr-6 text-right font-mono-ledger text-[14px] font-medium whitespace-nowrap ${
                          p.fails
                            ? 'text-[var(--color-accent)]'
                            : isSkipped
                            ? 'text-[var(--color-muted)]'
                            : 'text-[var(--color-ink)]'
                        }`}
                      >
                        {isSkipped ? '—' : formatInr(p.balance_after_paise)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Ask a question (AI explains only — never decides) */}
      <section className="ledger-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono-ledger font-medium bg-[var(--color-ai-soft)] text-[var(--color-ai)] border border-[var(--color-ai-border)]">
              <Sparkles className="w-3 h-3" />
              AI · EXPLAINS ONLY
            </span>
            <h2 className="font-serif-editorial text-[1.35rem] leading-tight">
              Ask about this week
            </h2>
          </div>
          <Link
            href="/trick"
            className="text-[12px] font-mono-ledger text-[var(--color-accent)] hover:underline underline-offset-4"
          >
            Try to trick the AI →
          </Link>
        </div>

        <form onSubmit={handleAsk} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            aria-label="Your question about this week"
            maxLength={500}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Why isn't skipping Netflix enough?"
            className="flex-1 px-3.5 py-2.5 rounded-[4px] border border-[var(--color-border-strong)] bg-[var(--color-paper)] text-[14px] text-[var(--color-ink)] placeholder:text-[var(--color-faint)] focus:outline-none focus:border-[var(--color-ink)]"
          />
          <button
            type="submit"
            disabled={asking || !question.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-[4px] bg-[var(--color-ink)] text-white text-[13px] font-medium hover:bg-[#1f2330] disabled:opacity-50 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            {asking ? 'Asking…' : 'Ask'}
          </button>
        </form>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {[
            'Why is skipping Netflix not enough?',
            'Can I skip rent this month?',
            'What was unusual last month?',
          ].map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => setQuestion(prompt)}
              className="px-2.5 py-1 rounded-full text-[11px] font-mono-ledger text-[var(--color-muted)] border border-[var(--color-border)] hover:border-[var(--color-border-strong)] hover:text-[var(--color-ink)] cursor-pointer"
            >
              {prompt}
            </button>
          ))}
        </div>

        {answer && (
          <div
            role="status"
            className={`mt-4 p-4 rounded-[6px] border text-[14px] leading-relaxed text-[var(--color-ink)] ${
              answer.fromAi
                ? 'border-[var(--color-ai-border)] bg-[var(--color-ai-soft)]/70'
                : 'border-[var(--color-border)] bg-[var(--color-surface-subtle)]'
            }`}
          >
            <div
              className={`eyebrow text-[10px] mb-1 ${
                answer.fromAi ? 'text-[var(--color-ai)]' : 'text-[var(--color-muted)]'
              }`}
            >
              {answer.fromAi ? 'AI explanation' : isLiveApi ? 'Close Call' : 'Sample answer (demo mode, no AI)'}
            </div>
            <p className="break-words">{answer.text}</p>
            {answer.hasPlan && (
              <Link
                href="/approvals"
                className="mt-3 inline-flex items-center gap-1.5 px-3 py-2 rounded-[4px] text-[12px] font-medium bg-[var(--color-ink)] text-white hover:bg-[#1f2330]"
              >
                Review the plan
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useApp } from '@/components/AppProvider';
import { Reminder } from '@/components/Reminder';
import { formatCountdown, formatInr, shortHash } from '@/lib/format';
import { listOf } from '@/lib/week';
import type { ProposedAction } from '@/lib/types';

const STATUS = {
  pending: 'Waiting for your yes',
  approved: 'Approved',
  collected: 'Approved',
  rejected: 'You said no',
  confirmed: 'Done',
} as const;

interface Feedback {
  id: string;
  good: boolean;
  text: string;
  rule?: string;
}

export function ApprovalsView() {
  const { actions, forecast, proposeAction, approveAction, rejectAction, confirmPausedAction } = useApp();
  const [now, setNow] = useState(() => Date.now());
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const counting = actions.some((a) => a.status === 'pending');
  useEffect(() => {
    if (!counting) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [counting]);

  /** One step at a time. `id` is where a problem is shown. */
  async function run(id: string, step: () => Promise<Omit<Feedback, 'id'> | void>) {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const answer = await step();
      if (answer) setFeedback({ id, ...answer });
    } catch (err) {
      setFeedback({ id, good: false, text: err instanceof Error ? err.message : 'Something went wrong. Please try again.' });
    } finally {
      setBusy(false);
    }
  }

  const nameOf = (id: string) => forecast.payments.find((p) => p.id === id)?.name ?? id;
  const fix = forecast.fixes[0];
  const fixNames = fix ? listOf(fix.skip.map(nameOf)) : '';
  const prepare = () => run('', async () => void (await proposeAction(fix.skip, `Pause ${fixNames} once`, fix.left_paise)));

  const approve = (a: ProposedAction, hash: string) =>
    run(a.id, async () => {
      const answer = await approveAction(a, hash);
      return answer.status === 'approved'
        ? { good: true, text: 'Approved. Now pause it in your UPI app.' }
        : { good: false, text: answer.message ?? 'The guard refused this.', rule: answer.rule };
    });

  /** What n8n receives after the approval. The guard makes the real one, with tomorrow's date in India. */
  const jobFor = (a: ProposedAction) => {
    const date = new Date(now + 24 * 3600 * 1000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    return JSON.stringify({ action_id: a.id, type: 'calendar_reminder', title: `${a.title} in your UPI app`, date }, null, 2);
  };
  async function copy(a: ProposedAction) {
    try {
      await navigator.clipboard.writeText(jobFor(a));
      setCopied(a.id);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      // Some browsers block the clipboard. The text can still be selected.
    }
  }

  return (
    <div className="page">
      <header className="top">
        <div>
          <h1>Approvals</h1>
          <p>Your yes counts for one exact plan, for 30 minutes, and only once. You pause the payment yourself, in your UPI app.</p>
        </div>
      </header>

      {actions.length === 0 && (
        <section className="card blank">
          <h2>No plans yet</h2>
          <p className="hint">{fix ? 'Choose a fix on the home page, or prepare the smallest one here.' : 'Nothing needs your approval.'}</p>
          {feedback && <p role="alert" className="problem">{feedback.text}</p>}
          <div className="stack">
            {fix && (
              <button type="button" className="btn blue" disabled={busy} onClick={() => void prepare()}>
                Prepare “Pause {fixNames} once”
              </button>
            )}
            <Link className="btn soft" href="/week">
              Back to the week
            </Link>
          </div>
        </section>
      )}

      <div className="plans">
        {actions.map((a) => {
          const time = formatCountdown(a.expires_at, now);
          const tooOld = a.status === 'pending' && time.expired;
          const approved = a.status === 'approved' || a.status === 'collected';
          const note = feedback?.id === a.id ? feedback : null;
          return (
            <article key={a.id} className={`card plan-card ${tooOld ? 'old' : a.status}`}>
              <div className="hd">
                <h2>{a.title}</h2>
                <p className="state">{tooOld ? 'Too old' : STATUS[a.status]}</p>
              </div>
              <dl>
                <div><dt>Left at the lowest point</dt><dd>{formatInr(a.left_paise)}</dd></div>
                <div><dt>Code of this exact plan</dt><dd title={a.hash}>{shortHash(a.hash)}</dd></div>
                {a.status === 'pending' && <div><dt>Runs out in</dt><dd>{tooOld ? 'Expired' : time.label}</dd></div>}
              </dl>

              {note && (
                <p role={note.good ? 'status' : 'alert'} className={note.good ? 'answer good' : 'answer'}>
                  {!note.good && note.rule && <b>Refused. </b>}
                  {note.text}
                  {note.rule && <small>Rule: {note.rule}</small>}
                </p>
              )}

              {tooOld && <p className="hint">It is more than 30 minutes old, so it can’t be approved. <Link className="text" href="/week">Make a new one</Link></p>}

              {a.status === 'pending' && !tooOld && (
                <>
                  <div className="stack">
                    <button type="button" className="btn blue" disabled={busy} onClick={() => void approve(a, a.hash)}>
                      Approve this plan
                    </button>
                    <button
                      type="button"
                      className="btn soft"
                      disabled={busy}
                      onClick={() => void run(a.id, async () => { await rejectAction(a.id); return { good: true, text: 'You said no. Nothing changes.' }; })}
                    >
                      No, drop it
                    </button>
                  </div>
                  <p className="cheat">
                    Want to cheat?
                    <button type="button" className="text" disabled={busy} onClick={() => void approve(a, 'changed_after_you_saw_it')}>
                      Approve a changed plan
                    </button>
                  </p>
                </>
              )}

              {approved && (
                <>
                  <div className="stack">
                    <button
                      type="button"
                      className="btn blue"
                      disabled={busy}
                      onClick={() => void run(a.id, async () => { await confirmPausedAction(a.id); return { good: true, text: 'Done. Your week now leaves this payment out.' }; })}
                    >
                      I’ve paused it
                    </button>
                  </div>
                  <Reminder plan={a} />
                  <p className="cheat">
                    Want to cheat?
                    <button type="button" className="text" disabled={busy} onClick={() => void approve(a, a.hash)}>
                      Approve it twice
                    </button>
                  </p>
                  <details>
                    <summary>What the reminder tool receives</summary>
                    <pre tabIndex={0}>{jobFor(a)}</pre>
                    <button type="button" className="btn soft" onClick={() => void copy(a)}>{copied === a.id ? 'Copied' : 'Copy'}</button>
                  </details>
                </>
              )}

              {a.status === 'confirmed' && !note && <p className="hint">This plan can’t be used again. <Link className="text" href="/week">See the new week</Link></p>}
            </article>
          );
        })}
      </div>
    </div>
  );
}

'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { formatInr } from '@/lib/format';
import { listOf } from '@/lib/week';
import type { ApproveResponse, ProposedAction } from '@/lib/types';
import { useApp } from './AppProvider';
import { Reminder } from './Reminder';
import type { Week } from './useWeek';

const textOf = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong. Please try again.');
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

export function FixPanel({ week }: { week: Week }) {
  const { choice, setChoice, setWillAdd, proposeAction, approveAction, rejectAction, confirmPausedAction, startOver } = useApp();
  const { base, approved, waiting, willAdd, fails, clears, fix, left, names, nameOf, when } = week;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function run(step: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await step();
    } catch (err) {
      setProblem(textOf(err));
    } finally {
      setBusy(false);
    }
  }
  const toTop = () => {
    if (matchMedia('(max-width: 999px)').matches) window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  function check(answer: ApproveResponse) {
    if (answer.status === 'approved') toTop();
    else setProblem(answer.message ?? 'The guard refused this plan.');
  }

  /** One press: the guard makes the plan, and the yes is given for exactly what was on the screen. */
  const approve = () =>
    run(async () => {
      const plan = await proposeAction(week.choice.skip, `Pause ${names} once`, left);
      if (plan.left_paise !== left || [...plan.skip].sort().join() !== [...week.choice.skip].sort().join()) {
        setProblem('The plan has changed. Look at the plan again before you approve it.');
        return;
      }
      check(await approveAction(plan, plan.hash));
    });
  const approveWaiting = (plan: ProposedAction) => run(async () => check(await approveAction(plan, plan.hash)));

  const alert = problem && (
    <p role="alert" className="problem">
      {problem}
    </p>
  );
  const firstPause = (skip: string[]) => base.payments.find((p) => skip.includes(p.id));

  if (approved) {
    const first = firstPause(approved.skip);
    return (
      <Panel title="One thing left for you">
        <ol className="steps">
          <li>Open the UPI app that pays for {names}.</li>
          <li>Find autopay. Some apps call it mandates.</li>
          <li>
            Pause {names}
            {first && ` before ${when(first.date)}`}.
          </li>
        </ol>
        <p className="hint">Close Call can’t touch your bank, so nothing changes until you do this.</p>
        <Reminder key={approved.id} plan={approved} />
        {alert}
        <Act>
          <button type="button" className="btn blue" disabled={busy} onClick={() => void run(() => confirmPausedAction(approved.id))}>
            I’ve paused it
          </button>
          <button type="button" className="btn soft" disabled={busy} onClick={() => void run(startOver)}>
            Start over
          </button>
        </Act>
      </Panel>
    );
  }

  if (waiting) {
    return (
      <Panel title="A plan is waiting for your yes">
        <p className="plan">
          <b>{waiting.title}</b>
          <small>{formatInr(waiting.left_paise)} would be left at the lowest point.</small>
        </p>
        <p className="hint">Your yes counts for this exact plan, once. It runs out at {clock(waiting.expires_at)}.</p>
        {alert}
        <Act>
          <button type="button" className="btn blue" disabled={busy} onClick={() => void approveWaiting(waiting)}>
            Approve this plan
          </button>
          <button type="button" className="btn soft" disabled={busy} onClick={() => void run(() => rejectAction(waiting.id))}>
            No, drop it
          </button>
        </Act>
      </Panel>
    );
  }

  if (willAdd && base.add_money) {
    return (
      <Panel title="One thing left for you">
        <ol className="steps">
          <li>
            Put {formatInr(base.add_money.amount_paise)} more in this account by {when(base.add_money.by)}.
          </li>
          <li>Keep it there until {when(base.payments[base.payments.length - 1].date)}.</li>
        </ol>
        <p className="hint">Close Call can’t move money, so nothing changes until you do this.</p>
        <Act>
          <button type="button" className="btn soft" onClick={() => setWillAdd(false)}>
            Choose another fix
          </button>
        </Act>
      </Panel>
    );
  }

  if (!fails) {
    return (
      <Panel title={base.payments.length ? 'Nothing to fix' : 'Nothing found yet'}>
        <p className="hint">
          {base.payments.length
            ? 'No plan is needed this week. Come back with a new statement when your payments change.'
            : 'We need the same payment in three months in a row to know that it is monthly.'}
        </p>
        <div className="stack">
          <Link className="btn blue" href="/upload">
            Use my own statement
          </Link>
          <button type="button" className="btn soft" disabled={busy} onClick={() => void run(startOver)}>
            Back to the sample week
          </button>
        </div>
      </Panel>
    );
  }

  const smallest = base.fixes[0];
  const adds = week.choice.addPaise > 0;
  return (
    <Panel title="Ways to fix it">
      <fieldset>
        <legend className="sr">Choose a fix</legend>
        {base.fixes.map((f) => (
          <label key={f.type}>
            <input type="radio" name="fix" checked={fix === f} onChange={() => setChoice({ skip: f.skip, addPaise: 0 })} />
            <span>
              <b>
                Pause {listOf(f.skip.map(nameOf))}
                {f.skip.length === 1 && ' once'}
              </b>
              <small>
                {f.type === 'just_enough' ? 'The smallest change' : `Once each, keeps a ${formatInr(base.cushion_paise)} cushion`}
              </small>
            </span>
            <em>{formatInr(f.left_paise)} left</em>
          </label>
        ))}
        {base.add_money && (
          <label>
            <input
              type="radio"
              name="fix"
              checked={adds}
              onChange={() => setChoice({ skip: [], addPaise: base.add_money!.amount_paise })}
            />
            <span>
              <b>
                Add {formatInr(base.add_money.amount_paise)} by {when(base.add_money.by)}
              </b>
              <small>Nothing is paused</small>
            </span>
            <em>₹0 left</em>
          </label>
        )}
      </fieldset>
      {base.fixes.length === 0 && <p className="hint">No payment here can be paused, so the only way is to add money.</p>}
      {alert}
      <Act
        text={
          adds
            ? `Add ${formatInr(week.choice.addPaise)}, nothing paused`
            : choice.skip.length === 0
              ? 'One small change fixes it'
              : clears
                ? `Pause ${names}, ${formatInr(left)} left`
                : `Still ${formatInr(-left)} short`
        }
      >
        {adds ? (
          <button type="button" className="btn blue" onClick={() => { setWillAdd(true); toTop(); }}>
            I’ll add the money
          </button>
        ) : choice.skip.length > 0 && clears ? (
          <button type="button" className="btn blue" disabled={busy} onClick={() => void approve()}>
            {busy ? 'Approving' : 'Approve this fix'}
          </button>
        ) : smallest ? (
          <button type="button" className="btn blue" onClick={() => setChoice({ skip: smallest.skip, addPaise: 0 })}>
            Try pausing {nameOf(smallest.skip[0])}{smallest.skip.length > 1 && ` and ${smallest.skip.length - 1} more`}
          </button>
        ) : (
          base.add_money && (
            <button type="button" className="btn blue" onClick={() => setChoice({ skip: [], addPaise: base.add_money!.amount_paise })}>
              See it with {formatInr(base.add_money.amount_paise)} more
            </button>
          )
        )}
      </Act>
    </Panel>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card fix" aria-labelledby="fix-title">
      <h2 id="fix-title">{title}</h2>
      {children}
    </section>
  );
}

/** On a phone this bar stays above the tabs, so the next step is always under the thumb. */
function Act({ text, children }: { text?: string; children: React.ReactNode }) {
  return (
    <div className="act">
      {text && <p aria-live="polite">{text}</p>}
      <div className="stack">{children}</div>
    </div>
  );
}

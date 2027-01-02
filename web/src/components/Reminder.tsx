'use client';

import React, { useState } from 'react';
import { longDate } from '@/lib/week';
import type { ProposedAction } from '@/lib/types';
import { useApp } from './AppProvider';

/**
 * One calendar reminder for an approved plan. There is no login, so there is only one
 * calendar: ours. That is why it is offered for the sample week only.
 */
export function Reminder({ plan }: { plan: ProposedAction }) {
  const { isLiveApi, isOwnFile, remind } = useApp();
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  if (!isLiveApi || isOwnFile) return null;

  async function add() {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      setAdded(await remind(plan));
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="remind" aria-live="polite">
      {added ? (
        <p>
          <b>Reminder added</b>
          <small>{longDate(added)}, 9:00 am, in our demo Google Calendar.</small>
        </p>
      ) : plan.status === 'collected' ? (
        <p>
          <b>Reminder already requested</b>
          <small>Each plan can ask for one reminder only.</small>
        </p>
      ) : (
        <>
          <button type="button" className="btn soft" disabled={busy} onClick={() => void add()}>
            {busy ? 'Adding the reminder' : 'Add a calendar reminder'}
          </button>
          {problem ? (
            <small className="problem">{problem}</small>
          ) : (
            <small>For tomorrow, 9:00 am. This demo uses our Google Calendar, not yours.</small>
          )}
        </>
      )}
    </div>
  );
}

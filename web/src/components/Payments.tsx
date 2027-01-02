'use client';

import React from 'react';
import { formatInr } from '@/lib/format';
import { canPause, shortDay } from '@/lib/week';
import { useApp } from './AppProvider';
import { lookAt } from './Go';
import type { Week } from './useWeek';

export function Payments({ week }: { week: Week }) {
  const { choice, setChoice } = useApp();
  const { base, forecast, approved, waiting, willAdd, fails } = week;
  const canChange = fails && !approved && !waiting && !willAdd;

  return (
    <section className="card pays" aria-labelledby="pays-title">
      <h2 id="pays-title">Payments in the next 14 days</h2>
      {base.payments.length === 0 && <p className="hint">None found yet. A statement of three months or more works best.</p>}
      <ul>
        {forecast.payments.map((p) => {
          const off = week.choice.skip.includes(p.id);
          return (
            <li
              key={p.id}
              className={off ? 'off' : p.fails ? 'bad' : undefined}
              onPointerEnter={(e) => e.pointerType === 'mouse' && lookAt(p.id)}
              onPointerLeave={(e) => e.pointerType === 'mouse' && lookAt(null)}
            >
              <span className="d">{shortDay(p.date)}</span>
              <span className="n">
                <b>{p.name}</b>
                <small>
                  {off
                    ? 'Paused once'
                    : p.fails
                      ? `Will bounce, ${formatInr(-p.balance_after_paise)} short`
                      : `${formatInr(p.balance_after_paise)} left after`}
                </small>
              </span>
              <span className="amt">{formatInr(p.amount_paise)}</span>
              {canPause(p) && canChange ? (
                <button
                  type="button"
                  className="btn soft"
                  aria-label={`${off ? 'Undo the pause for' : 'Pause'} ${p.name}`}
                  onClick={() =>
                    setChoice({ skip: off ? choice.skip.filter((id) => id !== p.id) : [...choice.skip, p.id], addPaise: 0 })
                  }
                >
                  {off ? 'Undo' : 'Pause'}
                </button>
              ) : (
                <span className="lk">{p.level === 'protected' ? 'Protected' : p.level === 'important' ? 'Important' : 'Optional'}</span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

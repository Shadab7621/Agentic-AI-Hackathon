'use client';

import React from 'react';
import Link from 'next/link';
import { useApp } from '@/components/AppProvider';
import { SpendingBars } from '@/components/SpendingBars';
import { formatInr, formatMonth, formatShortDate } from '@/lib/format';

export function MoneyView() {
  const { month, loading, error } = useApp();
  const name = formatMonth(month.month).replace(/ \d+$/, '');
  const bills = month.subscriptions.reduce((sum, s) => sum + s.amount_paise, 0);

  if (loading) {
    return (
      <section className="card" role="status" aria-busy={!error}>
        <p className="hint">{error ? 'The server did not answer. Press “Try again” above.' : 'Adding up your month.'}</p>
      </section>
    );
  }

  return (
    <div className="page">
      <header className="top">
        <div>
          <h1>Where {name} went</h1>
          <p>{month.summary}</p>
        </div>
        <dl>
          <div>
            <dt>Came in</dt>
            <dd>{formatInr(month.income_paise)}</dd>
          </div>
          <div>
            <dt>Went out</dt>
            <dd>{formatInr(month.spent_paise)}</dd>
          </div>
        </dl>
      </header>

      <section className="card spend" aria-labelledby="bars-title">
        <div className="hd">
          <h2 id="bars-title">By category</h2>
          <p className="key">
            <span><i className="k-bills" />Bills that come again</span>
            <span><i className="k-rest" />Everything else</span>
            <span><i className="k-mark" />Example limit</span>
          </p>
        </div>
        <SpendingBars categories={month.categories} limits />
      </section>

      <div className="two">
        <section className="card rl" aria-labelledby="odd-title">
          <h2 id="odd-title">Unusual</h2>
          {month.unusual.length === 0 && <p className="hint">Nothing unusual this month.</p>}
          <ul>
            {month.unusual.map((u, i) => (
              <li key={i}>
                <span>
                  {u.name}
                  <small>
                    {formatShortDate(u.date)}. {u.reason}
                  </small>
                </span>
                <b className="hot">{formatInr(u.amount_paise)}</b>
              </li>
            ))}
          </ul>
          {month.goals.map((g) => (
            <div key={g.name} className="goal">
              <h2>{g.name}</h2>
              <p className="hint">
                Example goal. {formatInr(g.saved_paise)} of {formatInr(g.target_paise)}, by {formatShortDate(g.reach_by)}.
              </p>
              <span className="track" aria-hidden="true">
                <i className="rest" style={{ width: `${Math.min(100, (g.saved_paise / Math.max(1, g.target_paise)) * 100)}%` }} />
              </span>
            </div>
          ))}
        </section>

        <section className="card rl" aria-labelledby="subs-title">
          <h2 id="subs-title">Comes back every month</h2>
          {month.subscriptions.length === 0 && <p className="hint">We found none in this month.</p>}
          <ul>
            {month.subscriptions.map((s, i) => (
              <li key={i}>
                <span>{s.name}</span>
                <b>{formatInr(s.amount_paise)}</b>
              </li>
            ))}
            {month.subscriptions.length > 1 && (
              <li className="sum">
                <span>Together</span>
                <b>{formatInr(bills)}</b>
              </li>
            )}
          </ul>
        </section>
      </div>

      <div className="more">
        <Link className="btn blue" href="/upload">
          Use my own statement
        </Link>
      </div>
    </div>
  );
}

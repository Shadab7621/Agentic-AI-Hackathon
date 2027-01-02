'use client';

import React from 'react';
import Link from 'next/link';
import { useApp } from '@/components/AppProvider';
import { AskCard } from '@/components/AskCard';
import { DayColumns } from '@/components/DayColumns';
import { FixPanel } from '@/components/FixPanel';
import { Payments } from '@/components/Payments';
import { Rupees } from '@/components/Rupees';
import { SpendingBars } from '@/components/SpendingBars';
import { useWeek, type Week } from '@/components/useWeek';
import { formatInr, formatMonth } from '@/lib/format';
import { listOf, longDate } from '@/lib/week';

/** The one sentence to read. Before approval it says "would", because a preview is not a result. */
function verdict(w: Week): { title: string; text: string } {
  const { base, forecast, names, left, when } = w;
  const check = base.data_check;
  const unsure =
    check.result === 'gap'
      ? ` The file does not add up: ${formatInr(Math.abs(check.gap_paise))} is missing, so a payment may be too.`
      : check.result === 'not_checked'
        ? ' The file had no opening and closing balance, so we could not check that every payment is here.'
        : '';

  if (base.payments.length === 0) {
    return { title: 'No monthly payments found', text: `Nothing repeats in the next 14 days.${unsure}` };
  }
  const end = base.payments[base.payments.length - 1];

  if (!w.clears) {
    const first = base.payments.find((p) => p.id === forecast.first_failure?.payment_id);
    if (!first || !forecast.first_failure) {
      return { title: 'This account is already below zero', text: `You are ${formatInr(forecast.total_short_paise)} short.${unsure}` };
    }
    const others = forecast.payments.filter((p) => p.fails && p.id !== first.id).map((p) => p.name);
    const also = others.length ? `, and ${listOf(others)} ${others.length > 1 ? 'fail' : 'fails'} too` : '';
    const cost =
      forecast.possible_charges_paise > 0
        ? ` This could cost you more than ${formatInr(forecast.possible_charges_paise)}. That is an example: your bank sets the charge.`
        : '';
    return {
      title: `${first.name} will bounce on ${when(first.date)}`,
      text: `You will be ${formatInr(forecast.first_failure.short_paise)} short${also}.${cost}${unsure}`,
    };
  }
  if (w.approved) {
    return { title: `Approved. Now pause ${names}`, text: `Do that and every payment clears, with ${formatInr(left)} left.${unsure}` };
  }
  if (w.willAdd) {
    return { title: `Now add ${formatInr(w.choice.addPaise)}`, text: `Do that by ${when(base.add_money!.by)} and every payment clears.${unsure}` };
  }
  if (w.chosen) {
    return { title: 'Every payment would clear', text: `${formatInr(left)} would be left after ${end.name} on ${when(end.date)}.${unsure}` };
  }
  return unsure
    ? { title: 'Nothing looks like it will fail, but we are not sure', text: unsure.trim() }
    : { title: 'Every payment clears', text: `${formatInr(left)} is left after ${end.name} on ${when(end.date)}.` };
}

export function WeekView() {
  const { loading, error, month, isOwnFile, actions } = useApp();
  const week = useWeek();
  const { base, forecast, days, before, scale, clears, when } = week;
  const last = base.payments[base.payments.length - 1];
  const due = base.payments.filter((p) => !week.choice.skip.includes(p.id)).reduce((sum, p) => sum + p.amount_paise, 0);
  const { title, text } = verdict(week);

  if (loading) {
    return (
      <div className="over" role="status" aria-busy={!error}>
        <section key="week" className="verdict loading">
          <h2>{error ? 'We can’t show your week yet' : 'Working out your week'}</h2>
          <p>{error ? 'The server did not answer. Press “Try again” above.' : 'Reading the payments and the balance.'}</p>
          <div className="ghost" aria-hidden="true">
            <i /><i /><i /><i /><i />
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="over">
      <header className="top">
        <div>
          <h1>{isOwnFile ? 'Your week' : 'Riya’s week'}</h1>
          <p>
            {isOwnFile ? 'From your file' : 'Sample account'}, {longDate(base.as_of)}
          </p>
        </div>
        <dl>
          <div>
            <dt>In the account</dt>
            <dd>
              <Rupees paise={base.balance_paise + week.choice.addPaise} />
            </dd>
          </div>
          {last && (
            <div>
              <dt>Due by {when(last.date)}</dt>
              <dd>
                <Rupees paise={due} />
              </dd>
            </div>
          )}
          {last && (
            <div className={clears ? undefined : 'bad'}>
              <dt>{clears ? (week.chosen ? 'Would be left' : 'Left') : 'Short'}</dt>
              <dd>
                <Rupees paise={clears ? week.left : forecast.total_short_paise} />
              </dd>
            </div>
          )}
        </dl>
      </header>

      <section key="week" className="verdict" aria-labelledby="verdict-title">
        <div aria-live="polite">
          <h2 id="verdict-title">{title}</h2>
          <p>{text}</p>
        </div>
        <DayColumns days={days} before={before} scale={scale} />
      </section>

      <FixPanel week={week} />
      <Payments week={week} />

      <div className="wide-only ask-slot">
        <AskCard />
      </div>

      <section className="card wide-only spend" aria-labelledby="spend-title">
        <div className="hd">
          <div>
            <h2 id="spend-title">Where {formatMonth(month.month).replace(/ \d+$/, '')} went</h2>
            <p>
              {formatInr(month.spent_paise)} went out and {formatInr(month.income_paise)} came in.
            </p>
          </div>
          <Link className="btn soft" href="/money">
            See the whole month
          </Link>
        </div>
        <SpendingBars categories={month.categories} />
      </section>

      <div className="more">
        <Link className="btn soft" href="/upload">
          Use my own statement
        </Link>
        {actions.length > 0 && (
          <Link className="btn soft phone-only" href="/approvals">
            See the approvals
          </Link>
        )}
      </div>
    </div>
  );
}

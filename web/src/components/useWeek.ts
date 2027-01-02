'use client';

import { useMemo } from 'react';
import { dayName, daysOf, listOf, lowestLeft, scaleOf, withChoice, type Choice } from '@/lib/week';
import { useApp } from './AppProvider';

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** Everything the dashboard shows, worked out from the forecast and the visitor's choice. */
export function useWeek() {
  const { forecast: base, actions, choice: picked, willAdd } = useApp();

  const known = (skip: string[]) => skip.length > 0 && skip.every((id) => base.payments.some((p) => p.id === id));
  const approved = actions.find((a) => (a.status === 'approved' || a.status === 'collected') && known(a.skip));
  const waiting = actions.find((a) => a.status === 'pending' && Date.parse(a.expires_at) > Date.now() && known(a.skip));
  const plan = approved ?? waiting;
  const skip = plan?.skip ?? picked.skip;
  const addPaise = plan ? 0 : picked.addPaise;

  return useMemo(() => {
    const choice: Choice = { skip, addPaise };
    const forecast = withChoice(base, choice);
    const days = daysOf(forecast, skip);
    const before = daysOf(base);
    const scale = scaleOf(before.map((d) => d.balance), base.add_money?.amount_paise ?? 0);
    const nameOf = (id: string) => base.payments.find((p) => p.id === id)?.name ?? id;
    const fails = base.payments.length > 0 && base.total_short_paise > 0;
    return {
      base,
      forecast,
      choice,
      days,
      before: before.map((d) => d.balance),
      scale,
      approved,
      waiting: approved ? undefined : waiting,
      willAdd: willAdd && !plan,
      /** The week fails when nothing is changed. */
      fails,
      /** Every payment clears with the choice applied. */
      clears: forecast.total_short_paise === 0,
      chosen: skip.length > 0 || addPaise > 0,
      fix: base.fixes.find((f) => same(f.skip, skip)),
      left: lowestLeft(forecast),
      names: listOf(skip.map(nameOf)),
      nameOf,
      when: (iso: string) => dayName(iso, base.as_of),
    };
    // The plan is found again on every render, but it only matters when its contents change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, skip.join(), addPaise, willAdd, approved, waiting]);
}

export type Week = ReturnType<typeof useWeek>;

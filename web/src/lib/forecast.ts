import type { ForecastResponse, ScheduledPayment } from './types.ts';

/**
 * Shows the same week with some payments paused, for the preview on the Plan page.
 * The guard works out the real forecast. This only repeats its sums, on its own payments.
 */
export function previewForecast(base: ForecastResponse, skip: string[]): ForecastResponse {
  if (skip.length === 0) return base;

  let balance = base.balance_paise;
  // An account that is already below zero is short, even when every payment is paused.
  let lowest = Math.min(0, base.balance_paise);
  let first_failure: ForecastResponse['first_failure'] = null;

  const payments: ScheduledPayment[] = base.payments.map((p) => {
    if (skip.includes(p.id)) return { ...p, balance_after_paise: balance, fails: false };
    balance -= p.amount_paise;
    lowest = Math.min(lowest, balance);
    if (balance < 0 && !first_failure) {
      first_failure = { payment_id: p.id, date: p.date, short_paise: -balance };
    }
    return { ...p, balance_after_paise: balance, fails: balance < 0 };
  });

  const short = Math.abs(lowest);
  return {
    ...base,
    payments,
    first_failure,
    total_short_paise: short,
    possible_charges_paise: short > 0 ? base.possible_charges_paise : 0,
    status: short > 0 ? 'at_risk' : base.data_check.result === 'ok' ? 'safe' : 'not_checked',
  };
}

/** "Gym + Netflix" for ["gym", "netflix"]. */
export function namesOf(forecast: ForecastResponse, ids: string[]): string {
  return ids.map((id) => forecast.payments.find((p) => p.id === id)?.name ?? id).join(' + ');
}

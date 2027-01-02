import { previewForecast } from './forecast.ts';
import type { ForecastResponse, ScheduledPayment } from './types.ts';

/** What the visitor is looking at: payments to pause once, or money to add. Never both. */
export interface Choice {
  skip: string[];
  addPaise: number;
}
export const NO_CHOICE: Choice = { skip: [], addPaise: 0 };

export interface Day {
  key: string;
  /** "Today" or "Wed 6". */
  label: string;
  /** "Wednesday 6 January". */
  long: string;
  before: number;
  balance: number;
  payments: { id: string; name: string; amount_paise: number; paused: boolean }[];
  /** Words in place of amounts, for the picture on the front page. It belongs to nobody. */
  words?: { level: string; under: string; note: string };
}

const utc = (iso: string) => new Date(`${iso}T00:00:00Z`);
// One formatter for each style: building them is slow.
const made = new Map<string, Intl.DateTimeFormat>();
function show(iso: string, options: Intl.DateTimeFormatOptions) {
  const key = JSON.stringify(options);
  let format = made.get(key);
  if (!format) made.set(key, (format = new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' })));
  return format.format(utc(iso));
}

export const longDate = (iso: string) => show(iso, { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
export const shortDay = (iso: string) => show(iso, { weekday: 'short', day: 'numeric' }).replace(',', '');

/** "Wednesday" while that can only mean one day, otherwise "14 January". */
export function dayName(iso: string, asOf: string): string {
  const days = Math.round((utc(iso).getTime() - utc(asOf).getTime()) / 86_400_000);
  if (days === 0) return 'today';
  return days > 0 && days < 7 ? show(iso, { weekday: 'long' }) : show(iso, { day: 'numeric', month: 'long' });
}

/** "Gym", "Gym and Netflix", "Gym, Netflix and Figma". */
export const listOf = (names: string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** The same week with the choice applied. The sums for pausing are in forecast.ts. */
export function withChoice(base: ForecastResponse, { skip, addPaise }: Choice): ForecastResponse {
  const f = previewForecast(base, skip);
  if (addPaise === 0) return f;
  return previewForecast({ ...f, balance_paise: f.balance_paise + addPaise }, [RECOUNT]);
}
/** No payment has this id, so nothing is paused, but the balances are added up again. */
const RECOUNT = '-';

/** Today, and then every day that has a payment, with the balance when that day ends. */
export function daysOf(f: ForecastResponse, skip: string[] = []): Day[] {
  const days: Day[] = [
    { key: 'today', label: 'Today', long: longDate(f.as_of), before: f.balance_paise, balance: f.balance_paise, payments: [] },
  ];
  for (const p of f.payments) {
    let day = days[days.length - 1];
    if (day.key !== p.date) {
      day = { key: p.date, label: shortDay(p.date), long: longDate(p.date), before: day.balance, balance: day.balance, payments: [] };
      days.push(day);
    }
    day.balance = p.balance_after_paise;
    day.payments.push({ id: p.id, name: p.name, amount_paise: p.amount_paise, paused: skip.includes(p.id) });
  }
  return days;
}

/** The lowest balance after any payment that is not paused. */
export const lowestLeft = (f: ForecastResponse) => Math.min(f.balance_paise, ...f.payments.map((p) => p.balance_after_paise));

/** The same rule as in the guard: only protected payments can never be paused. */
export const canPause = (p: ScheduledPayment) => p.level !== 'protected';

/* ---------- How tall each column is ---------- */

/** Share of the height for balances under the limit, when there are much bigger ones too. */
const LOW = 0.74;
/** Room under the floor, as a share of the height above it. */
export const DEEP = 0.25;

export interface Scale {
  limit: number;
  max: number;
  /** True when columns over the limit are squeezed. They carry a cut mark. */
  cut: boolean;
}

function roundUp(n: number): number {
  const ten = 10 ** Math.floor(Math.log10(n));
  return ([1, 1.5, 2, 2.5, 3, 4, 5, 7.5].find((s) => s * ten >= n) ?? 10) * ten;
}

/**
 * A salary of ₹80,000 beside a gap of ₹848 would make the gap invisible. So if some
 * balances are far smaller than the biggest, the small ones are drawn to scale and the
 * big ones are cut.
 */
export function scaleOf(balances: number[], extra = 0): Scale {
  const max = Math.max(1, ...balances) + extra;
  const deep = -Math.min(0, ...balances);
  const small = Math.max(0, ...balances.filter((b) => b > 0 && b <= max / 3));
  const limit = small || deep ? roundUp(Math.max(small * 1.25, (deep * LOW) / DEEP, 1)) : max;
  return limit < max * 0.8 ? { limit, max, cut: true } : { limit: Math.max(max, deep / DEEP), max, cut: false };
}

/** 0 to 1: how much of the height above the floor this balance fills. */
export function heightOf(b: number, s: Scale): number {
  if (b <= 0) return 0;
  if (!s.cut) return Math.min(1, b / s.limit);
  return b <= s.limit ? (b / s.limit) * LOW : Math.min(1, LOW + ((b - s.limit) / (s.max - s.limit)) * (1 - LOW));
}

/** The same unit, for how far a balance reaches under the floor. */
export const depthOf = (b: number, s: Scale) => (b >= 0 ? 0 : Math.min(DEEP, (-b / s.limit) * (s.cut ? LOW : 1)));

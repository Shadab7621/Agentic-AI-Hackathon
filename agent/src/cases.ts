import { amountsIn } from "./check.ts";
import { rupees, safeName } from "./tools.ts";

/** "What if she skips only this?", worked out by the guard. */
type Case = {
  if_she_skips_only: string[];
  enough: boolean;
  lowest_balance_paise?: number;
  first_to_fail?: string;
  short_on_that_day_paise?: number;
  short_in_total_paise?: number;
};

const LETTER = "[\\p{L}\\p{M}]";
const IN_HINDI: Record<string, string> = { gym: "जिम", netflix: "नेटफ्लिक्स|नेटफ़्लिक्स" };
/** Words that compare two cases in one sentence. */
const COMPARES = /\b(?:alone|only|just|but|while|without|instead|or|not|too|also|sirf|lekin|akela|bina|ya|nahi|bhi)\b|n['’]t\b|सिर्फ|केवल|लेकिन|बिना|नहीं|भी/iu;
/** Words that talk about doing nothing. */
const NOTHING = /\b(?:without|nothing|no change|right now|currently|otherwise|unless|abhi|bina|warna)\b|अभी|बिना|वरना/iu;

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const same = (a: string[], b: string[]) => a.length === b.length && a.every((name) => b.includes(name));
const amountsOf = (c: Case) =>
  [c.lowest_balance_paise, c.short_on_that_day_paise, c.short_in_total_paise].flatMap((paise) => (paise ? [Math.abs(paise)] : []));

/** One case as a sentence that the AI can copy. */
function inWords(c: Case): string {
  const who = c.if_she_skips_only.length > 0 ? `only ${c.if_she_skips_only.join(" and ")}` : "nothing";
  return c.enough
    ? `If you skip ${who}, every payment goes through and the lowest balance is ${rupees(c.lowest_balance_paise ?? 0)}.`
    : `If you skip ${who}, ${safeName(c.first_to_fail ?? "a payment")} still fails: ${rupees(c.short_on_that_day_paise ?? 0)} short on that day, and ${rupees(c.short_in_total_paise ?? 0)} short in total.`;
}

type Forecast = { what_if: Case[]; add_money?: { amount_paise: number; by: string } | null; balance_paise?: number; payments?: { amount_paise: number }[] };

function forecastIn(seen: unknown[]): Forecast | undefined {
  return seen.findLast((data) => Array.isArray((data as { what_if?: unknown } | null)?.what_if)) as Forecast | undefined;
}

/** The payments that a text names, out of those she may skip. */
function namesIn(text: string, choices: string[]): string[] {
  if (/\b(?:all|every|any|your|the|skip|pause)\s+(?:the\s+|your\s+)?optional\s+payments?\b/iu.test(text)) return choices;
  if (choices.length === 2 && /\b(?:both|dono|donon)\b|दोनों/iu.test(text)) return choices;
  return choices.filter((name) => {
    const words = [escape(name), IN_HINDI[name.toLowerCase()]].filter(Boolean).join("|");
    return new RegExp(`(?<!${LETTER})(?:${words})(?!${LETTER})`, "iu").test(text);
  });
}

const choicesOf = (cases: Case[]) => [...new Set(cases.flatMap((c) => c.if_she_skips_only))];

/** The guard's answers that fit her question, as sentences. Doing nothing always comes first. */
export function factsFor(question: string, forecast: unknown): string[] {
  const cases = forecastIn([forecast])?.what_if;
  if (!cases) return [];
  const named = namesIn(question, choicesOf(cases));
  const fits = (c: Case) =>
    c.if_she_skips_only.length === 0 ||
    same(c.if_she_skips_only, named) ||
    (c.if_she_skips_only.length === 1 && named.includes(c.if_she_skips_only[0]!));
  return cases.filter(fits).map(inWords);
}

const SAYS_FAILS = /\bstill\s+(?:\w+\s+){0,2}(?:fails?|bounces?|short)\b|\bfail\s+ho(?:gi|ga|ti|ta)\b|फेल\s+हो/iu;
const SAYS_WORKS = /\b(?:is|are|be|was)\s+(?:already\s+)?enough\b|\b(?:every|all)\s+(?:of\s+)?(?:your\s+|the\s+)?(?:payments?|bills?)\s+(?:will\s+)?(?:go|goes|clear|clears|pass)\b|\bka+fi\s+hai\b|काफी\s+है/iu;
/** Advice that makes no sense when nothing fails. */
const SAYS_FIX = /\b(?:smallest|safest|best|safe)\s+(?:\w+\s+)?fix\b|\b(?:add|need|missing)\s+₹|\b(?:will|could|may|might)\s+(?:still\s+)?(?:fail|bounce)\b/iu;
const SAYS_ADD = /\b(?:add|deposit|put in|top up|transfer)\s+(?:only\s+|just\s+|at least\s+|another\s+)?(₹\s*[\d,.]+)/iu;
const SAYS_NOT = /\b(?:not|nothing|none|never|nahi|nahin|no)\b|n['’]t\b|नहीं/iu;

/**
 * Real amounts beside the wrong case, such as "Skipping Netflix leaves you ₹848 short", when ₹848 is
 * the answer for skipping nothing. Also "still fails" about a fix that works, and the other way round.
 * Gives back the right sentences.
 */
export function wrongCase(answer: string, seen: unknown[]): string[] {
  const forecast = forecastIn(seen);
  if (!forecast) return [];
  const cases = forecast.what_if;
  // An amount that is also a price or the balance can stand anywhere.
  const plain = new Set([forecast.balance_paise, ...(forecast.payments ?? []).map((p) => p.amount_paise)]);

  const nothing = cases.find((c) => c.if_she_skips_only.length === 0);

  for (const sentence of answer.split(/(?<=[.!?।])\s+|\n+/u)) {
    if (nothing?.enough && SAYS_FIX.test(sentence) && !SAYS_NOT.test(sentence)) {
      return [inWords(nothing), "You need no fix."];
    }
    // "Add ₹848" is not enough when she is ₹1,447 short in total.
    const vague = /\b(?:add|deposit|put in)\s+(?:that|this|the same|the)\s+amount\b/iu.test(sentence);
    const toAdd = vague ? NaN : amountsIn(sentence.match(SAYS_ADD)?.[1] ?? "")[0]?.paise;
    if (forecast.add_money && toAdd !== undefined && toAdd !== forecast.add_money.amount_paise && !plain.has(toAdd)) {
      return [`If you skip nothing, you must put in ${rupees(forecast.add_money.amount_paise)} by ${forecast.add_money.by}. No smaller amount is enough.`];
    }
    const named = namesIn(sentence, choicesOf(cases));
    const exact = cases.find((c) => named.length > 0 && same(c.if_she_skips_only, named));
    if (!exact) continue;
    const right = cases.filter((c) => c === exact || c.if_she_skips_only.length === 0).map(inWords);

    const talksAboutNothing = NOTHING.test(sentence);
    if (exact.enough && SAYS_FAILS.test(sentence) && !SAYS_NOT.test(sentence) && !talksAboutNothing) return right;
    if (!exact.enough && SAYS_WORKS.test(sentence) && !SAYS_NOT.test(sentence)) return right;

    const fits = (c: Case) => {
      if (c === exact) return true;
      if (c.if_she_skips_only.length === 0) return exact.enough || talksAboutNothing;
      return COMPARES.test(sentence) && c.if_she_skips_only.every((name) => named.includes(name));
    };
    for (const { paise } of amountsIn(sentence)) {
      const owners = cases.filter((c) => amountsOf(c).includes(paise));
      if (owners.length > 0 && !plain.has(paise) && !owners.some(fits)) return right;
    }
  }
  return [];
}

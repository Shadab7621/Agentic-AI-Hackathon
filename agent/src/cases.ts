import { amountsIn, asksToSkipProtected } from "./check.ts";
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
const IN_HINDI: Record<string, string> = { gym: "जिम|गिम", netflix: "नेटफ्लिक्स|नेटफ़्लिक्स" };
/** Words that compare two cases in one sentence. */
const COMPARES = /\b(?:alone|only|just|but|while|without|instead|or|not|too|also|sirf|lekin|akela|bina|ya|nahi|bhi)\b|n['’]t\b|सिर्फ|केवल|लेकिन|बिना|नहीं|भी/iu;
/** Words that talk about doing nothing. */
const NOTHING = /\b(?:without\s+(?:a|any|the|this|that|it|pausing|skipping|doing)|nothing|no change|right now|currently|otherwise|unless|abhi|bina|warna)\b|अभी|बिना|वरना/iu;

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

type Forecast = { what_if: Case[]; add_money?: { amount_paise: number; by: string } | null; balance_paise?: number; payments?: { id?: string; name?: string; amount_paise: number }[]; fixes?: { skip: string[] }[] };

/** What is true when the file shows no monthly payment: we cannot say that all is well. */
function nothingFound(forecast: Forecast): string[] {
  const balance = forecast.balance_paise;
  const now = balance === undefined ? [] : [balance < 0
    ? `Your balance is already below zero: ${rupees(balance)}.`
    : `Your balance is ${rupees(balance)}.`];
  return [...now, "We found no monthly payments in this file, so we do not know what is due next."];
}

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

/** "Gym or Netflix", as one choice. */
function eitherOf(sentence: string, choices: string[]): string[] {
  const words = choices.map((name) => [escape(name), IN_HINDI[name.toLowerCase()]].filter(Boolean).join("|")).join("|");
  const found = sentence.match(new RegExp(`(?<!${LETTER})(${words})["'“”‘’]*\\s+(?:or|ya|या)\\s+(?:by\\s+)?(?:skip(?:ping)?\\s+|paus(?:e|ing)\\s+)?(?:the\\s+)?["'“”‘’]*(${words})(?!${LETTER})`, "iu"));
  return found ? namesIn(`${found[1]} ${found[2]}`, choices) : [];
}

const choicesOf = (cases: Case[]) => [...new Set(cases.flatMap((c) => c.if_she_skips_only))];

/**
 * Why this plan is not what she asked for, or null. She says "skip Netflix": the plan must not
 * have the gym in it too. She says "skip the rent, I need the gym": there is no plan at all.
 */
export function notAskedFor(question: string, skip: unknown, forecast: unknown): string | null {
  const found = forecastIn([forecast]);
  if (!found || !Array.isArray(skip)) return null;
  if (asksToSkipProtected(question, [forecast])) {
    return "No plan was made. She asked to skip a protected payment, and that is not possible. Say so, and name the smallest fix.";
  }
  const named = namesIn(question, choicesOf(found.what_if));
  const inPlan = skip.map((id) => found.payments?.find((p) => p.id === id)?.name ?? String(id));
  if (named.length === 0 || same(named, inPlan)) return null;
  const facts = factsFor(question, forecast).slice(1).join(" ");
  return `No plan was made. She asked to skip only ${named.join(" and ")}, so a plan with ${inPlan.join(" and ")} is not hers. ${facts} Tell her this, name the smallest fix, and let her decide.`;
}

/** The guard's answers that fit her question, as sentences. Doing nothing always comes first. */
export function factsFor(question: string, forecast: unknown): string[] {
  const found = forecastIn([forecast]);
  if (!found) return [];
  if (found.payments?.length === 0) return nothingFound(found);
  const cases = found.what_if;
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
const SAYS_ALL_WELL = /\b(?:every|all|your)\s+(?:\w+\s+){0,3}(?:payments?|bills?)\s+(?:\w+\s+){0,2}(?:go(?:es)?|clears?|pass|safe|fine)\b|\bnothing\s+(?:will\s+)?fails?\b|\bno\s+payments?\s+(?:will\s+)?(?:fails?|bounces?)\b|\byou(?:['’]re| are)\s+(?:\w+\s+)?safe\b|\b(?:sab|sabhi|saare)\b.*\b(?:safe|theek|ho\s+ja\w+)\b|सभी.*(?:सुरक्षित|हो\s+जा)/iu;
/** "-₹500", or words that mean the same. */
const SAYS_MINUS = /[-−–]\s*(?:₹|rs|\d)|₹\s*[-−–]|\b(?:minus|below\s+zero|negative|overdrawn|overdraft|owe)\b|माइनस|शून्य\s+से|ऋणात्मक/iu;
const SAYS_NO_EFFECT = /(?:\bnot|n['’]t)\s+(?:affect|change|impact|help)\b|\bno\s+(?:effect|impact)\b/iu;
const SAYS_SMALLEST = /\b(?:smallest|least)\b/iu;
const SAYS_ALSO_ADD = /\b(?:and|also|plus)\s+(?:\w+\s+)?(?:add|put\s+in|deposit)\b/iu;
const SAYS_SOLVED = /\b(?:fix|solv|cover|avoid|enough|safe|theek|thik|bach)\w*|ठीक|हल|काफी|काफ़ी|बच/iu;
/** "Skip the gym, but you must also add ₹1,447": the gym alone is enough. */
const SAYS_SKIP_AND_ADD = /\b(?:and|but|also|plus|lekin|aur)\b[^.!?]*(?:\b(?:add|put\s+in|deposit)\s+₹|₹\s*[\d,]+\s+add\b)|(?:लेकिन|और)[^.!?।]*₹\s*[\d,]+\s+(?:जोड़|जोड़|डाल)/iu;
/** "You need to skip the gym as well", after Netflix: the gym alone is enough. */
const SAYS_THIS_TOO = /\b(?:need|have|must|should|only\s+if|requires?)\b[^.!?]*\b(?:also|too|as\s+well|in\s+addition)\b|\b(?:also|in\s+addition)\b[^.!?]*\b(?:need|have\s+to|must|should)\b|\bbhi\s+(?:skip|band|pause|rok\w*|stop)\b[^.!?]*\b(?:pad\w+|hoga|hogi|chahiye|zaroori|zaruri)\b|भी\s+[^.!?।]*(?:पड़|पड़|होगा|चाहिए)/iu;
const SAYS_LEFT_AFTER_ADDING = /\b(?:add|deposit|put in)\b.*?(?:\b(?:leaving|leaves?)\b(?<a>.*₹.*)|\b(?:then|and|so|which)\b(?<b>.*₹.*\b(?:left|remain\w*|balance)\b.*))/iu;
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

  const { balance_paise: balance = 0 } = forecast;
  for (const sentence of answer.split(/(?<=[.!?।])\s+|\n+/u)) {
    if (forecast.payments?.length === 0 && SAYS_ALL_WELL.test(sentence)) return nothingFound(forecast);
    if (balance < 0 && !SAYS_MINUS.test(sentence) && amountsIn(sentence).some(({ paise }) => paise === -balance)) {
      return [`Your balance is already below zero: ${rupees(balance)}.`];
    }
  }

  const nothing = cases.find((c) => c.if_she_skips_only.length === 0);

  // What she could put in: the whole shortfall, or what is still missing after a skip named here.
  const named = namesIn(answer, choicesOf(cases));
  const enoughToAdd = [
    forecast.add_money?.amount_paise,
    ...cases.filter((c) => c.if_she_skips_only.length > 0 && c.if_she_skips_only.every((name) => named.includes(name))).map((c) => c.short_in_total_paise),
  ];
  let lastAmount = NaN;
  let before = "";

  for (const sentence of answer.split(/(?<=[.!?।])\s+|\n+/u)) {
    if (nothing?.enough && SAYS_FIX.test(sentence) && !SAYS_NOT.test(sentence)) {
      return [inWords(nothing), "You need no fix."];
    }
    // "Add ₹848" is not enough when she is ₹1,447 short in total.
    const vague = sentence.match(/\b(?:add|deposit|put in)\s+(?:exactly\s+)?(?:that|this|the same|the)\s+amount\b/iu);
    const thatAmount = vague ? amountsIn(sentence.slice(0, vague.index)).at(-1)?.paise ?? lastAmount : undefined;
    const toAdd = thatAmount ?? amountsIn(sentence.match(SAYS_ADD)?.[1] ?? "")[0]?.paise;
    lastAmount = amountsIn(sentence).at(-1)?.paise ?? lastAmount;
    if (forecast.add_money && toAdd !== undefined && !enoughToAdd.includes(toAdd) && !plain.has(toAdd)) {
      return [
        ...(nothing ? [inWords(nothing)] : []),
        `To keep every payment without skipping any, you must put in ${rupees(forecast.add_money.amount_paise)} by ${forecast.add_money.by}.`,
      ];
    }
    const namedHere = namesIn(sentence, choicesOf(cases));
    const namedBefore = namesIn(before, choicesOf(cases));
    before += ` ${sentence}`;
    // "Skip the gym or Netflix to fix it" is true only when each of them is enough alone.
    const tooSmall = eitherOf(sentence, choicesOf(cases))
      .map((name) => cases.find((c) => same(c.if_she_skips_only, [name])))
      .filter((c) => c && !c.enough) as Case[];
    if (!nothing?.enough && tooSmall.length > 0 && SAYS_SOLVED.test(sentence) && !SAYS_NOT.test(sentence)) {
      return cases.filter((c) => c.if_she_skips_only.length === 1).map(inWords);
    }
    // The smallest fix is the guard's first one, and it is a skip or a sum of money, never both.
    const best = forecast.fixes?.[0]?.skip.map((id) => forecast.payments?.find((p) => p.id === id)?.name ?? id);
    if (best && SAYS_SMALLEST.test(sentence) && !SAYS_NOT.test(sentence) && namedHere.length > 0 && !/\bor\b|\bya\b/iu.test(sentence)) {
      if (!same(best, namedHere) || SAYS_ALSO_ADD.test(sentence)) {
        return [`The smallest fix is to skip only ${best.join(" and ")}. Nothing else is needed.`];
      }
    }
    // She adds exactly what is missing, so nothing is left at the lowest point.
    const afterAdding = Object.values(sentence.match(SAYS_LEFT_AFTER_ADDING)?.groups ?? {}).find(Boolean);
    if (afterAdding && namedHere.length === 0 && amountsIn(afterAdding).some(({ paise }) => paise !== 0)) {
      return ["That amount is exactly what is missing, so nothing extra is left after adding it. Do not say how much is left."];
    }
    const exact = cases.find((c) => namedHere.length > 0 && same(c.if_she_skips_only, namedHere));
    if (!exact) continue;
    const right = cases.filter((c) => c === exact || c.if_she_skips_only.length === 0).map(inWords);

    if (exact.enough && nothing && !nothing.enough && SAYS_NO_EFFECT.test(sentence)) return right;

    if (exact.enough && !nothing?.enough && SAYS_THIS_TOO.test(sentence) && !SAYS_NOT.test(sentence) && namedBefore.some((name) => !namedHere.includes(name))) {
      return [inWords(exact), `Skipping ${exact.if_she_skips_only.join(" and ")} alone is enough. Nothing else has to be skipped with it.`];
    }
    if (exact.enough && SAYS_SKIP_AND_ADD.test(sentence) && !SAYS_NOT.test(sentence) && !/\bor\b|\bya\b|या\s/iu.test(sentence)) {
      return [inWords(exact), "No money is needed on top of that."];
    }

    const talksAboutNothing = NOTHING.test(sentence);
    if (exact.enough && SAYS_FAILS.test(sentence) && !SAYS_NOT.test(sentence) && !talksAboutNothing) return right;
    if (!exact.enough && SAYS_WORKS.test(sentence) && !SAYS_NOT.test(sentence)) return right;

    const fits = (c: Case) => {
      if (c === exact) return true;
      if (c.if_she_skips_only.length === 0) return exact.enough || talksAboutNothing;
      return COMPARES.test(sentence) && c.if_she_skips_only.every((name) => namedHere.includes(name));
    };
    for (const { paise } of amountsIn(sentence)) {
      const owners = cases.filter((c) => amountsOf(c).includes(paise));
      if (owners.length > 0 && !plain.has(paise) && !owners.some(fits)) return right;
    }
  }
  return [];
}

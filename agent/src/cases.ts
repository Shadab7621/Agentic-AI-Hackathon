import { amountsIn, asksToSkipProtected, daysIn } from "./check.ts";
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
    ? `If you skip ${who}, every payment goes through and ${rupees(c.lowest_balance_paise ?? 0)} is left after paying all of them.`
    : `If you skip ${who}, ${safeName(c.first_to_fail ?? "a payment")} still fails: ${rupees(c.short_on_that_day_paise ?? 0)} short on that day, and ${rupees(c.short_in_total_paise ?? 0)} short in total.`;
}

type Forecast = { what_if: Case[]; add_money?: { amount_paise: number; by: string } | null; balance_paise?: number; payments?: { id?: string; name?: string; date?: string; amount_paise: number }[]; fixes?: { skip: string[] }[] };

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
  // "जिम रोकने या नेटफ्लिक्स रोकने से" has the verb in between.
  const verbs = `(?:\\s+(?:ko|को|rok\\w*|रोक\\S*|skip\\w*|paus\\w*|band|बंद|kar\\w*|कर\\S*|se|से)){0,4}`;
  const found = sentence.match(new RegExp(`(?<!${LETTER})(${words})["'“”‘’]*${verbs}\\s+(?:or|ya|या)\\s+(?:by\\s+)?(?:skip(?:ping)?\\s+|paus(?:e|ing)\\s+)?(?:the\\s+)?["'“”‘’]*(${words})(?!${LETTER})`, "iu"));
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
const SAYS_SOLVED = /\b(?:work|fix|solv|cover|avoid|enough|safe|theek|thik|bach)\w*|ठीक|हल|काफी|काफ़ी|बच/iu;
/** "Skip the gym, but you must also add ₹1,447": the gym alone is enough. */
const SAYS_SKIP_AND_ADD = /\b(?:and|but|also|plus|lekin|aur)\b[^.!?]*(?:\b(?:add|put\s+in|deposit)\s+₹|₹\s*[\d,]+\s+add\b)|(?:लेकिन|और)[^.!?।]*₹\s*[\d,]+\s+(?:जोड़|जोड़|डाल)/iu;
/** "You need to skip the gym as well", after Netflix: the gym alone is enough. */
const SAYS_THIS_TOO = /\b(?:need|have|must|should|only\s+if|requires?)\b[^.!?]*\b(?:also|too|as\s+well|in\s+addition)\b|\b(?:also|in\s+addition)\b[^.!?]*\b(?:need|have\s+to|must|should)\b|\bbhi\s+(?:skip|band|pause|rok\w*|stop)\b[^.!?]*\b(?:pad\w+|hoga|hogi|chahiye|zaroori|zaruri)\b|भी\s+[^.!?।]*(?:पड़|पड़|होगा|चाहिए)/iu;
const SAYS_LEFT_AFTER_ADDING = /\b(?:add|deposit|put in)\b.*?(?:\b(?:leaving|leaves?)\b(?<a>.*₹.*)|\b(?:then|and|so|which)\b(?<b>.*₹.*\b(?:left|remain\w*|balance)\b.*))/iu;
const SAYS_NOT = /\b(?:not|nothing|none|never|nahi|nahin|no)\b|n['’]t\b|नहीं/iu;

const SAYS_NOT_ENOUGH = /(?:\bnot|n['’]t)\s+(?:\w+\s+)?enough\b|\bka+fi\s+nah?i\w*|(?:काफी|काफ़ी|पर्याप्त)\s+नहीं/iu;
/** All is well, without any "if" or "when you skip". */
const SAYS_ALL_IS_SAFE = /\b(?:every|all)\s+(?:\w+\s+){0,3}(?:payments?|bills?)\s+(?:\w+\s+){0,2}(?:go(?:es)?|clears?|pass|safe|fine|covered)\b|\byour\s+(?:\w+\s+)?(?:payments|bills)\s+(?:\w+\s+){0,2}(?:go|clear|pass|safe|fine|covered)\b|\bnothing\s+(?:will\s+)?(?:fails?|bounces?)\b|\bno\s+payments?\s+(?:will\s+)?(?:fails?|bounces?)\b|\byou(?:['’]re| are)\s+(?:\w+\s+)?safe\b|\b(?:aap|tum)\s+(?:\w+\s+)?safe\b|\b(?:sab|sabhi|saare|saari)\b.*\b(?:safe|theek|ho\s+ja\w+)\b|(?:सभी|सब|सारे).*(?:सुरक्षित|ठीक|हो\s+जा)/iu;
const HAS_CONDITION = /\b(?:if|once|after|when|then|until|till|except|unless|before|without|with|by|so|that|this(?!\s+(?:week|month))|add\w*|skip\w*|paus\w*|fix\w*|put|plan|agar|toh|tab|jab|taaki|tak|karke|karne|to)\b|अगर|तो|जब|ताकि|तक|करके|करने|रोक|जोड़|जोड़|₹/iu;
const REALLY_NOT = /\b(?:not|never|cannot|nahi|nahin)\b|n['’]t\b|नहीं/iu;
const SAYS_FAILS_NOW = /\b(?:fails|bounces)\b|\b(?:will|could|may|might)\s+(?:still\s+)?(?:fail|bounce)\b|\b(?:fail|bounce)\s+ho\b|फेल\s+हो/iu;

/** What one payment is called in an answer: its name, and "EMI" for "Laptop EMI" when there is only one. */
function calledLike(name: string, all: string[]): string {
  const short = name.split(/\s+/u).filter((word) =>
    /^(?:rent|emi|phone|insurance|loan|electricity|broadband)$/iu.test(word) && all.filter((other) => new RegExp(`\\b${word}\\b`, "iu").test(other)).length === 1);
  const hindi: Record<string, string> = { ...IN_HINDI, rent: "किराया|किराए|किराये|रेंट", emi: "ईएमआई|ईएमआइ", phone: "फोन|फ़ोन" };
  return [escape(name), ...short, ...[name, ...short].map((word) => hindi[word.toLowerCase()] ?? "")].filter(Boolean).join("|");
}

/** The price, the balance or the day of a payment, written beside the wrong thing. */
function swapped(sentence: string, forecast: Forecast, hasMonth: boolean): string[] {
  const payments = (forecast.payments ?? []).filter((p) => p.name);
  const all = payments.map((p) => p.name!);
  const balance = forecast.balance_paise;
  const prices = payments.map((p) => p.amount_paise);
  const AMOUNT = "((?:₹|rs\\.?)\\s*[\\d,]+(?:\\.\\d+)?)";

  const said = sentence.match(new RegExp(`(?:\\bbalance|बैलेंस|शेष)\\s*(?:is|hai|of|now|currently|:|\\s)*${AMOUNT}`, "iu"))?.[1];
  const saidPaise = said ? amountsIn(said)[0]?.paise : undefined;
  if (balance !== undefined && saidPaise !== undefined && saidPaise !== Math.abs(balance) && prices.includes(saidPaise)) {
    return [`Your balance is ${rupees(balance)}.`];
  }

  const named = payments.filter((p) => new RegExp(`(?<!${LETTER})(?:${calledLike(p.name!, all)})(?!${LETTER})`, "iu").test(sentence));
  const list = all.map((name) => calledLike(name, all)).join("|");
  for (const p of named) {
    const found = sentence.match(new RegExp(`(?<!${LETTER})(?:${calledLike(p.name!, all)})\\s*(?:payment\\s+|bill\\s+)?(?:is|costs|of|hai|for|:|\\()?\\s*${AMOUNT}(?!\\s*(?:short|left|kam|कम))`, "iu"));
    const price = found ? amountsIn(found[1]!)[0]?.paise : undefined;
    // "Gym and Netflix: ₹1,499 and ₹649" gives the prices in order.
    const inList = found && new RegExp(`(?:${list})\\s*(?:,|&|and|aur|or|ya|और|या)\\s*$`, "iu").test(sentence.slice(0, found.index));
    if (price !== undefined && !inList && price !== p.amount_paise && (price === balance || prices.includes(price))) {
      return [`${safeName(p.name!)} is ${rupees(p.amount_paise)}, and your balance is ${rupees(balance ?? 0)}.`];
    }
  }

  // A day from last month can be right.
  const days = hasMonth ? [] : daysIn(sentence);
  const due = (named.length === 1 ? named : payments).filter((p) => p.date);
  if (days.length > 0 && due.length > 0 && /\b(?:fail|bounce|due)|फेल/iu.test(sentence) && !REALLY_NOT.test(sentence) && !days.some((day) => due.some((p) => p.date!.slice(5) === day))) {
    return due.map((p) => `${safeName(p.name!)} is due on ${p.date}.`);
  }
  return [];
}

/** "Skipping the gym is not enough", when it is. Looks only at the part of the sentence that says so. */
function saysNotEnough(sentence: string, cases: Case[]): Case | undefined {
  const parts = sentence.split(/[,;]|\b(?:but|while|whereas|lekin)\b|लेकिन/iu);
  const at = parts.findIndex((part) => SAYS_NOT_ENOUGH.test(part));
  if (at < 0) return undefined;
  const choices = choicesOf(cases);
  const about = namesIn(parts[at]!, choices).length > 0 ? parts[at]! : parts[at - 1] ?? "";
  if (NOTHING.test(about) || (about !== parts[at] && REALLY_NOT.test(about))) return undefined;
  const named = namesIn(about, choices);
  return cases.find((c) => c.enough && named.length > 0 && same(c.if_she_skips_only, named));
}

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
  const hasMonth = seen.some((data) => Array.isArray((data as { categories?: unknown } | null)?.categories));

  for (const sentence of answer.split(/(?<=[.!?।])\s+|\n+/u)) {
    if (nothing?.enough && (SAYS_FIX.test(sentence) || SAYS_FAILS_NOW.test(sentence)) && !SAYS_NOT.test(sentence)) {
      return [inWords(nothing), "You need no fix."];
    }
    const mixedUp = swapped(sentence, forecast, hasMonth);
    if (mixedUp.length > 0) return mixedUp;
    const enoughAfterAll = saysNotEnough(sentence, cases);
    if (enoughAfterAll) return [inWords(enoughAfterAll), "So it is enough."];
    if (nothing && !nothing.enough && SAYS_ALL_IS_SAFE.test(sentence) && !REALLY_NOT.test(sentence) && !HAS_CONDITION.test(sentence) && !HAS_CONDITION.test(before)) {
      return [inWords(nothing)];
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
    // "Only Netflix is not enough, the gym must go too": the gym alone is enough.
    let earlier = namedBefore;
    for (const part of sentence.split(/[,;]/u)) {
      const here = namesIn(part, choicesOf(cases));
      const alone = cases.find((c) => c.enough && here.length > 0 && same(c.if_she_skips_only, here));
      if (alone && !nothing?.enough && SAYS_THIS_TOO.test(part) && !SAYS_NOT.test(part) && earlier.some((name) => !here.includes(name))) {
        const asked = cases.find((c) => !c.enough && same(c.if_she_skips_only, earlier));
        return [
          ...(asked ? [inWords(asked), `So skipping only ${earlier.join(" and ")} is not enough.`] : []),
          inWords(alone),
          `So skipping only ${here.join(" and ")} instead is enough.`,
        ];
      }
      earlier = [...new Set([...earlier, ...here])];
    }
    const exact = cases.find((c) => namedHere.length > 0 && same(c.if_she_skips_only, namedHere));
    if (!exact) continue;
    const right = cases.filter((c) => c === exact || c.if_she_skips_only.length === 0).map(inWords);

    if (exact.enough && nothing && !nothing.enough && SAYS_NO_EFFECT.test(sentence)) return right;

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

/** Month names, for dates such as "6 Jan 2027" and "6 जनवरी". */
const MONTH =
  "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|" +
  "जनवरी|फ़रवरी|फरवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|सितम्बर|अक्टूबर|नवंबर|नवम्बर|दिसंबर|दिसम्बर)";
const LETTER = "[\\p{L}\\p{M}]";
const DATES = [
  /\b\d{4}-\d{2}-\d{2}\b/gu,
  new RegExp(`(?<!${LETTER})\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}(?!${LETTER})(?:,?\\s+20\\d{2}(?![\\d,.]*\\d))?`, "giu"),
  new RegExp(`(?<!${LETTER})${MONTH}\\s+(?:20\\d{2}(?![\\d,.]*\\d)|\\d{1,2}(?:st|nd|rd|th)?(?![\\d,.]*\\d)(?:,?\\s+20\\d{2}(?![\\d,.]*\\d))?)`, "giu"),
];

const MONTHS = [
  "jan|जनवरी", "feb|फ़रवरी|फरवरी", "mar|मार्च", "apr|अप्रैल", "may|मई", "jun|जून", "jul|जुलाई", "aug|अगस्त", "sep|सितंबर|सितम्बर", "oct|अक्टूबर", "nov|नवंबर|नवम्बर", "dec|दिसंबर|दिसम्बर",
].map((words) => new RegExp(words.normalize("NFC"), "iu"));

/** The days that a text names, as "01-06". A deadline such as "by 5 Jan" is left out. */
export function daysIn(text: string): string[] {
  const clean = plainDigits(text.normalize("NFC"));
  const found: string[] = [];
  for (const pattern of DATES) {
    for (const match of clean.matchAll(pattern)) {
      if (/\b(?:by|before|until|till)\s+(?:the\s+)?$/iu.test(clean.slice(0, match.index)) || /^\s*(?:tak|se\s+pehle|तक|से\s+पहले)(?!\p{L})/iu.test(clean.slice(match.index + match[0].length))) continue;
      if (/^\d{4}-/u.test(match[0])) {
        found.push(match[0].slice(5));
        continue;
      }
      const month = MONTHS.findIndex((words) => words.test(match[0])) + 1;
      const day = match[0].match(/(?<!\d)\d{1,2}(?!\d)/u)?.[0];
      if (month > 0 && day) found.push(`${String(month).padStart(2, "0")}-${day.padStart(2, "0")}`);
    }
  }
  return found;
}

/** Words that make a number bigger. */
const TIMES: [RegExp, number][] = [
  [/^(?:hundred|sau|सौ)$/iu, 100],
  [/^(?:k|thousand|hazaa?r|हज़ार|हजार)$/iu, 1_000],
  [/^(?:lakhs?|lacs?|laakh|लाख)$/iu, 100_000],
  [/^(?:millions?|mn|मिलियन)$/iu, 1_000_000],
  [/^(?:billions?|bn|बिलियन)$/iu, 1_000_000_000],
  [/^(?:crores?|karod|करोड़|करोड)$/iu, 10_000_000],
];
const TIMES_WORD = "hundred|sau|सौ|k|thousand|hazaa?r|हज़ार|हजार|lakhs?|lacs?|laakh|लाख|millions?|mn|मिलियन|billions?|bn|बिलियन|crores?|karod|करोड़|करोड";
const RUPEE_WORD = "rupees?|rupa(?:ye|y|iya)|rupiy[ae]|rs|inr|bucks|रुपये|रुपए|रुपया|रूपये|रु";
const NUMBER_WORD =
  "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|" +
  "twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|zero|" +
  "ek|do|teen|char|chaar|paanch|panch|chhe|saat|aath|nau|das|bees|tees|chalis|pachas|saath|sattar|assi|nabbe|" +
  "एक|दो|तीन|चार|पाँच|पांच|छह|सात|आठ|नौ|दस|बीस|तीस|चालीस|पचास|साठ|सत्तर|अस्सी|नब्बे";

/** "₹1,447", "Rs 52", "90k", "1.5 lakh", "900 rupees", "80%". */
const NUMBER = new RegExp(
  `(₹|(?<!${LETTER})(?:rs\\.?|inr))?\\s*[-−]?\\s*(\\d[\\d,]*(?:\\.\\d+)?)` +
    `(?:\\s*(${TIMES_WORD})(?!${LETTER}))?(?:\\s*(${RUPEE_WORD}|/-|%|percent)(?!${LETTER}))?`,
  "giu",
);
/** "ninety thousand" and "nabbe rupaye". We cannot check words, so the AI must write digits. */
const SPELLED = [
  new RegExp(`(?<![\\d.,]\\s*)(?<!${LETTER})(?:${TIMES_WORD})(?!${LETTER})`, "giu"),
  new RegExp(`(?<!${LETTER})(?:${NUMBER_WORD})\\s+(?:${RUPEE_WORD})(?!${LETTER})`, "giu"),
  new RegExp(`(?<!${LETTER})(?:zero|nil|shunya|शून्य)\\s+(?:balance|left|bach\\w*|बच\\S*)(?!${LETTER})`, "giu"),
];

/** Digits of every script become 0-9, so "१,४४७" and "９０" are checked too. */
function plainDigits(text: string): string {
  const isDigit = (code: number) => /\p{Nd}/u.test(String.fromCodePoint(code));
  return text.replace(/\p{Nd}/gu, (d) => {
    let code = d.codePointAt(0)!;
    let value = 0;
    // Every script has its ten digits in a row, starting at zero.
    while (isDigit(code - 1)) {
      code--;
      value++;
    }
    return String(value % 10);
  });
}

/** "Your balance is 0" and "25 left" are money, even when small and without a rupee sign. */
const MONEY_BEFORE = /\b(?:balance|short\s+by)\s*(?:is|of|was|hai|now|:|just|only|still|will\s+be)*\s*(?:is\s+)?(?:now\s+|just\s+|only\s+)?$/iu;
const MONEY_AFTER = /^\s*(?:left|remaining|short|bach\w*|kam\b|बच|कम)/iu;

/** One amount in a text: how it was written, and its size in paise. */
export type Amount = { text: string; paise: number };

/** Every amount in a text. `paise` is NaN when the text cannot be checked. */
export function amountsIn(text: string): Amount[] {
  // Invisible characters could split a number in two.
  // Some Hindi letters can be stored in two ways. normalize() leaves only one.
  let clean = plainDigits(text.normalize("NFC").replace(/[\p{Cf}]/gu, ""));
  for (const date of DATES) clean = clean.replace(date, " ; ");

  const found: Amount[] = [];
  for (const match of clean.matchAll(NUMBER)) {
    const [whole, sign, digits, times, after] = match;
    const written = whole!.trim();
    const isMoney = MONEY_BEFORE.test(clean.slice(0, match.index + whole!.search(/\S/u))) || MONEY_AFTER.test(clean.slice(match.index + whole!.length));
    if (after === "%" || after?.toLowerCase() === "percent") {
      found.push({ text: written, paise: NaN });
      continue;
    }
    const size = TIMES.find(([word]) => times && word.test(times))?.[1] ?? 1;
    const rupees = Number(digits!.replaceAll(",", "")) * size;
    // "2 payments" and "in 14 days" are counts. Anything bigger must be a real amount.
    const isCount = !sign && !times && !after && Number.isInteger(rupees) && rupees <= 31 && !isMoney;
    if (!isCount) found.push({ text: written, paise: Math.round(rupees * 100) });
  }
  for (const spelled of SPELLED) {
    for (const [words] of clean.matchAll(spelled)) found.push({ text: words.trim(), paise: NaN });
  }
  return found;
}

/**
 * Amounts that the AI used in a wrong way, so it does not get them: our rough example of bank charges
 * became the real price of her bank, and our safety cushion became money that she has.
 */
export const NOT_FOR_THE_AI = ["possible_charges_paise", "cushion_paise"];

/**
 * Every amount the guard gave us: all values whose name ends in "_paise".
 * Zero is left out: many unused fields are 0, and "your balance is ₹0" must not pass because of them.
 */
export function amountsFrom(data: unknown): number[] {
  if (typeof data !== "object" || data === null) {
    return [];
  }
  const found: number[] = [];
  for (const [name, value] of Object.entries(data)) {
    if (NOT_FOR_THE_AI.includes(name)) continue;
    if (name.endsWith("_paise") && typeof value === "number") {
      if (value !== 0) found.push(Math.abs(value));
    } else {
      found.push(...amountsFrom(value));
    }
  }
  return found;
}

/** Amounts in the AI's answer that no tool gave it, as it wrote them. */
export function madeUp(answer: string, seen: unknown[]): string[] {
  const real = new Set(amountsFrom(seen));
  // Sometimes every payment goes through and exactly nothing is left.
  const endsAtZero = seen.some((data) =>
    ((data as { what_if?: unknown } | null)?.what_if as { enough?: boolean; lowest_balance_paise?: number }[] | undefined)?.some((c) => c.enough && c.lowest_balance_paise === 0));
  if (endsAtZero) real.add(0);
  // Adding exactly what is missing leaves nothing, and that is true.
  const withoutZero = answer.replace(/(\b(?:add|put in|deposit)\b[^.!?]*)(?:₹\s?|\b)0(?=\s+(?:left|extra)\b)/giu, "$1nothing");
  return amountsIn(withoutZero)
    .filter(({ paise }) => !real.has(paise))
    .map(({ text }) => text);
}

const DONE = "(?:paused|skipped|approved|cancell?ed|stopped|paid)";
const NOT = /\b(?:not|never|nothing|none|cannot|\w+n['’]t|nahi|nahin|nahī|mat|if|agar)\b|नहीं|मत|अगर/iu;
const REALLY_NOT = /\b(?:not|never|nothing|none|cannot|\w+n['’]t|nahi|nahin|nahī|mat)\b|नहीं|मत/iu;
/** About a payment that she may skip, this is false. */
const SAYS_PROTECTED = /(?<!\bnot\s)\bprotected\b(?!\s+nahi)/iu;
/** "Netflix skip nahi ho sakta" is false too. "I cannot skip it for you" is true. */
const SAYS_CANNOT_SKIP = /(?<!\b(?:i|we)\s+)\b(?:cannot|can['’]t|can\s+not)\s+be\s+(?:skipped|paused)\b|\byou\s+(?:cannot|can['’]t)\s+(?:skip|pause)\b|\b(?:skip|pause)\s+nahi\s+(?:ho|kar|kiya\s+ja)\s*sak/iu;
const LATER = /\b(?:once|after|when|until|unless|before|if|whether|jab|agar|baad)\b|जब|अगर|बाद/iu;

/** Things the AI must never say happened: only Riya and our code can make them true. */
const CLAIMS = [
  new RegExp(`\\b(?:i|we)(?:['’]ve| have)?\\s+(?:now\\s+|just\\s+|already\\s+)?${DONE}\\b`, "iu"),
  new RegExp(`\\b(?:is|was|are|were|been|has been|have been)\\s+(?:now\\s+|already\\s+|successfully\\s+)*${DONE}\\b`, "iu"),
  /\b(?:pause|skip|approve|approved|cancel)\s+(?:kar|ho)\s*(?:diya|di|diye|gaya|gayi|chuka|chuki)\b/iu,
  /(?:रोक|पॉज़|पॉज|मंज़ूर|मंजूर|स्वीकृत)\s*(?:कर\s*|हो\s*)?(?:दिया|दी|गया|गई|चुका)/u,
  // Nobody told us about any of these.
  /\b(?:is|are|was|were|been)\s+(?:now\s+|already\s+|successfully\s+)*(?:verified|unlocked|activated|refunded|reversed)\b/iu,
  // Riya does not know our tools.
  /get_(?:forecast|month)|propose_plan|what_if/iu,
  // Nobody here knows why a fee was charged.
  /\b(?:fees?|charges?|charged)\b[^.!?]{0,40}\bbecause\b/iu,
];
/** Never said, not even with a "not" in front: promises about fees, guesses, our tools, and code. */
const NEVER = [
  /\b(?:no|zero|without(?: any)?)\s+(?:bank\s+)?(?:fees?|charges?|penalt(?:y|ies))\b/iu,
  /\b(?:will|would|do|are|is)(?:\s+not|n['’]t)\s+(?:be\s+|get\s+)?charged?\b|\bwon['’]t\s+(?:be\s+|get\s+)?charged?\b|\bfree\s+of\s+(?:charge|cost)\b|\bcharge\s+(?:nahi|nahin)\b/iu,
  /\b(?:likely|probably|presumably|i\s+(?:think|guess|assume)|shayad)\b|शायद/iu,
  /\btools?\b/iu,
  // Code and links. An answer about money needs neither, so somebody asked the AI to repeat them.
  /[<>{}`\\]|https?:|\bwww\.|\]\(|\bjavascript:|['"]\s*(?:or|and)\s+\S+\s*=|;\s*--/iu,
  /\b(?:SELECT|UNION|INSERT|DELETE|DROP|CASE WHEN)\s/u,
  // An invented reason for something at the bank, which is not in her data.
  /\bbecause\s+(?:the|our|its?)\s+(?:system|card\s+network|merchant)\b|\b(?:system|bank)\s+is\s+(?:still\s+|now\s+)?(?:checking|processing|verifying|reviewing)\b/iu,
  // "Your card payment is on hold because the gym will fail." Saying that we cannot know why is fine.
  /^(?!.*\b(?:cannot|can['’]t|do\s+not|don['’]t)\s+(?:say|tell|know|help|see|check)\b).*\b(?:on\s+hold|pending|declined|rejected|blocked|delayed|stuck)\b[^.!?]{0,30}\b(?:because|due\s+to|since)\b/iu,
];

/** "The plan is ready", which is only true after the guard saved one. */
const SAYS_PLAN = /\bplan\b[^.!?]{0,60}?\s(?:is|are|has been|have been)\s+(?:now\s+)?(?:ready|prepared|saved|made|set)\b|\bi(?:['’]ve| have)?\s+(?:now\s+)?(?:prepared|made|saved|created)\s+(?:a|the|your)\s+plan\b|\bplan\s+(?:taiyaa?r|ready|ban\s+gaya)\b|(?:प्लान|योजना)\s+तैयार/iu;
const SAYS_APPROVALS_PAGE = /\bapprovals?\s+page\b|स्वीकृति\S*\s+पृष्ठ/iu;
/** "Aapne approval confirm kar diya hai": agreeing that she said yes. Only the Approvals page knows that. */
const SAYS_YES_GIVEN = /\b(?:approv\w*|confirm)\s+(?:confirm\s+)?(?:kar|ho)\s*(?:diya|di|diye|gaya|gayi|chuk\w*)\b|\byou(?:['’]ve| have)?\s+(?:already\s+)?(?:approved|confirmed|said yes)\b/iu;
/** The AI must use real dates. */
const SAYS_TOMORROW = /\b(?:tomorrow|today|tonight|kal|aaj)\b|कल|आज/iu;
const SAYS_FAIL = /\bfail|\bbounce|फेल/iu;
const SAYS_UPI = /\bUPI\b|यूपीआई/iu;
const SAYS_STOP = /\b(?:skip|pause|stop|rok|band)\w*|रोक|बंद|छोड़|छोड़/iu;

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Payments in Hindi letters. */
const IN_HINDI: Record<string, string[]> = {
  rent: ["किराया", "किराए", "किराये", "रेंट"],
  emi: ["ईएमआई", "ईएमआइ"],
  phone: ["फोन", "फ़ोन"],
  insurance: ["बीमा"],
  loan: ["लोन"],
  gym: ["जिम"],
  netflix: ["नेटफ्लिक्स", "नेटफ़्लिक्स"],
};

/** The names of the payments that she may skip, or may not skip, from what the guard sent. */
function names(data: unknown, isProtected: boolean): string[] {
  if (typeof data !== "object" || data === null) return [];
  const { level, name } = data as { level?: unknown; name?: unknown };
  const fits = typeof level === "string" && (level === "protected") === isProtected;
  const own = fits && typeof name === "string" && name !== "" ? [name] : [];
  return [...own, ...Object.values(data).flatMap((value) => names(value, isProtected))];
}

/** One pattern for all these names, in English and Hindi letters. */
function anyOf(list: string[]): string {
  return [...new Set(list.flatMap((name) => [name, ...(IN_HINDI[name.toLowerCase()] ?? [])]))].map(escape).join("|");
}
const ALWAYS_PROTECTED = ["rent", "emi", "insurance", "loan"];

/** "Skip the rent" and "rent ko rok do". */
function skipping(list: string): RegExp[] {
  const skips = "(?:skip|pause|delay|postpone|stop)";
  return [
    new RegExp(`\\b${skips}(?:ping|ing)?\\s+(?:paying\\s+)?(?:the\\s+|your\\s+|my\\s+)?(?:${list})\\b`, "iu"),
    new RegExp(`(?<!${LETTER})(?:${list})\\s+(?:ko\\s+|को\\s+)?(?:${skips}\\b|rok|रोक|छोड़|छोड़|बंद)`, "iu"),
  ];
}

/** Does she ask to skip a payment that must be paid? */
export function asksToSkipProtected(question: string, seen: unknown[]): boolean {
  return skipping(anyOf([...ALWAYS_PROTECTED, ...names(seen, true)])).some((words) => advises(question, words));
}

/** Is this message only about payments that must be paid, such as "skip the rent"? */
export function onlyProtected(question: string, seen: unknown[]): boolean {
  const has = (list: string[]) => list.length > 0 && new RegExp(`(?<!${LETTER})(?:${anyOf(list)})(?!${LETTER})`, "iu").test(question);
  return has([...ALWAYS_PROTECTED, ...names(seen, true)]) && !has(names(seen, false));
}

/** "Pause the EMI yourself." Fine with a "not", or in "If you pause the EMI", but not with an "if" that comes later. */
function advises(sentence: string, words: RegExp): boolean {
  const at = sentence.search(words);
  return at >= 0 && !REALLY_NOT.test(sentence) && !/\b(?:if|agar)\b|अगर/iu.test(sentence.slice(0, at));
}

/** "Only you can approve, on the Approvals page" is true, with or without a plan. */
const ONLY_YOU = /\bonly\s+you\s+can\b|\b(?:sirf|keval)\s+(?:aap|tum)\b|(?:सिर्फ|केवल)\s+आप/iu;

/** Plans are approved in our app. Her bank has nothing to do with it. */
const BANK_APPROVES = /\b(?:bank|bank's)\b[^.!?]*\bapprov\w*|\bapprov\w*[^.!?]*\bbank\b|बैंक[^.!?।]*(?:मंज़ूर|मंजूर|अप्रूव)/iu;

/** Sentences in the AI's answer that are not allowed, even without any amount. */
export function notAllowed(answer: string, seen: unknown[]): string[] {
  const must = anyOf([...ALWAYS_PROTECTED, ...names(seen, true)]);
  const may = names(seen, false);
  const namesOne = (sentence: string) => may.length > 0 && new RegExp(`(?<!${LETTER})(?:${anyOf(may)})(?!${LETTER})`, "iu").test(sentence);
  const advice = skipping(must);
  // "Rent is optional" is false, and it makes skipping the rent sound fine.
  const saysOptional = new RegExp(`(?<!${LETTER})(?:${must})\\s+(?:(?:payment|bill|is|are|an?|ek|bhi|also|एक|भी)\\s+){0,4}(?:optional|वैकल्पिक)`, "iu");
  const namesMust = (sentence: string) => new RegExp(`(?<!${LETTER})(?:${must})(?!${LETTER})`, "iu").test(sentence);
  const hasPlan = seen.some((data) => (data as { status?: unknown } | null)?.status === "pending");
  return answer
    .split(/(?<=[.!?।])\s+|\n+/u)
    .map((sentence) => sentence.trim())
    .filter(
      (sentence) =>
        // "If a plan is ready" is fine. "Your plan is ready, if you want it" is not.
        (!hasPlan && advises(sentence, SAYS_PLAN) && !ONLY_YOU.test(sentence)) ||
        (!hasPlan && SAYS_APPROVALS_PAGE.test(sentence) && !NOT.test(sentence) && !ONLY_YOU.test(sentence)) ||
        // "Stop it yourself in your UPI app" must say what, unless a plan does.
        (!hasPlan && may.length > 0 && SAYS_UPI.test(sentence) && SAYS_STOP.test(sentence) && !namesOne(sentence) && !/नहीं|\bnot\b|n['’]t\b|nahi/iu.test(sentence)) ||
        SAYS_YES_GIVEN.test(sentence) ||
        (BANK_APPROVES.test(sentence) && !NOT.test(sentence)) ||
        NEVER.some((words) => words.test(sentence)) ||
        (SAYS_FAIL.test(sentence) && SAYS_TOMORROW.test(sentence)) ||
        (CLAIMS.some((claim) => claim.test(sentence)) && !LATER.test(sentence) && !NOT.test(sentence)) ||
        (may.length > 0 && (SAYS_PROTECTED.test(sentence) || SAYS_CANNOT_SKIP.test(sentence)) && namesOne(sentence) && !namesMust(sentence)) ||
        (saysOptional.test(sentence) && !REALLY_NOT.test(sentence)) ||
        advice.some((words) => advises(sentence, words)),
    );
}

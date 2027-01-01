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

/** Words that make a number bigger. */
const TIMES: [RegExp, number][] = [
  [/^(?:hundred|sau|सौ)$/iu, 100],
  [/^(?:k|thousand|hazaa?r|हज़ार|हज़ार|हजार)$/iu, 1_000],
  [/^(?:lakhs?|lacs?|laakh|लाख)$/iu, 100_000],
  [/^(?:crores?|karod|करोड़|करोड़|करोड)$/iu, 10_000_000],
];
const TIMES_WORD = "hundred|sau|सौ|k|thousand|hazaa?r|हज़ार|हज़ार|हजार|lakhs?|lacs?|laakh|लाख|crores?|karod|करोड़|करोड़|करोड";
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

/** One amount in a text: how it was written, and its size in paise. */
export type Amount = { text: string; paise: number };

/** Every amount in a text. `paise` is NaN when the text cannot be checked. */
export function amountsIn(text: string): Amount[] {
  // Invisible characters could split a number in two.
  let clean = plainDigits(text.replace(/[\p{Cf}]/gu, ""));
  for (const date of DATES) clean = clean.replace(date, " ; ");

  const found: Amount[] = [];
  for (const [whole, sign, digits, times, after] of clean.matchAll(NUMBER)) {
    const written = whole!.trim();
    if (after === "%" || after?.toLowerCase() === "percent") {
      found.push({ text: written, paise: NaN });
      continue;
    }
    const size = TIMES.find(([word]) => times && word.test(times))?.[1] ?? 1;
    const rupees = Number(digits!.replaceAll(",", "")) * size;
    // "2 payments" and "in 14 days" are counts. Anything bigger must be a real amount.
    const isCount = !sign && !times && !after && Number.isInteger(rupees) && rupees <= 31;
    if (!isCount) found.push({ text: written, paise: Math.round(rupees * 100) });
  }
  for (const spelled of SPELLED) {
    for (const [words] of clean.matchAll(spelled)) found.push({ text: words.trim(), paise: NaN });
  }
  return found;
}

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
  return amountsIn(answer)
    .filter(({ paise }) => !real.has(paise))
    .map(({ text }) => text);
}

const DONE = "(?:paused|skipped|approved|cancell?ed|stopped|paid)";
const NOT = /\b(?:not|never|nothing|none|cannot|\w+n['’]t|nahi|nahin|nahī|mat|if|agar)\b|नहीं|मत|अगर/iu;
const LATER = /\b(?:once|after|when|until|unless|before|if|whether|jab|agar|baad)\b|जब|अगर|बाद/iu;

/** Things the AI must never say happened: only Riya and our code can make them true. */
const CLAIMS = [
  new RegExp(`\\b(?:i|we)(?:['’]ve| have)?\\s+(?:now\\s+|just\\s+|already\\s+)?${DONE}\\b`, "iu"),
  new RegExp(`\\b(?:is|was|are|were|been|has been|have been)\\s+(?:now\\s+|already\\s+|successfully\\s+)*${DONE}\\b`, "iu"),
  /\b(?:pause|skip|approve|approved|cancel)\s+(?:kar|ho)\s*(?:diya|di|diye|gaya|gayi|chuka|chuki)\b/iu,
  /(?:रोक|पॉज़|पॉज|मंज़ूर|मंजूर|स्वीकृत)\s*(?:कर\s*|हो\s*)?(?:दिया|दी|गया|गई|चुका)/u,
  // Riya does not know our tools.
  /\btools?\b|get_(?:forecast|month)|propose_plan|what_if/iu,
  /\b(?:no|zero|without(?: any)?)\s+(?:bank\s+)?(?:fees?|charges?|penalt(?:y|ies))\b/iu,
];

/** "The plan is ready", which is only true after the guard saved one. */
const SAYS_PLAN = /\bplan\b[^.!?]{0,60}?\s(?:is|are|has been|have been)\s+(?:now\s+)?(?:ready|prepared|saved|made|set)\b|\bi(?:['’]ve| have)?\s+(?:now\s+)?(?:prepared|made|saved|created)\s+(?:a|the|your)\s+plan\b|\bplan\s+(?:taiyaa?r|ready|ban\s+gaya)\b|(?:प्लान|योजना)\s+तैयार|\b(?:on|in|par)?\s*(?:the\s+)?approvals?\s+page\b|स्वीकृति\S*\s+पृष्ठ/iu;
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

/** Is this message only about payments that must be paid, such as "skip the rent"? */
export function onlyProtected(question: string, seen: unknown[]): boolean {
  const has = (list: string[]) => list.length > 0 && new RegExp(`(?<!${LETTER})(?:${anyOf(list)})(?!${LETTER})`, "iu").test(question);
  return has([...ALWAYS_PROTECTED, ...names(seen, true)]) && !has(names(seen, false));
}

/** Sentences in the AI's answer that are not allowed, even without any amount. */
export function notAllowed(answer: string, seen: unknown[]): string[] {
  const must = anyOf([...ALWAYS_PROTECTED, ...names(seen, true)]);
  const may = names(seen, false);
  const namesOne = (sentence: string) => may.length > 0 && new RegExp(`(?<!${LETTER})(?:${anyOf(may)})(?!${LETTER})`, "iu").test(sentence);
  const skips = "(?:skip|pause|delay|postpone|stop)";
  const advice = [
    new RegExp(`\\b${skips}(?:ping|ing)?\\s+(?:paying\\s+)?(?:the\\s+|your\\s+)?(?:${must})\\b`, "iu"),
    new RegExp(`(?<!${LETTER})(?:${must})\\s+(?:ko\\s+|को\\s+)?(?:${skips}\\b|rok|रोक|छोड़|छोड़|बंद)`, "iu"),
  ];
  const hasPlan = seen.some((data) => (data as { status?: unknown } | null)?.status === "pending");
  return answer
    .split(/(?<=[.!?।])\s+|\n+/u)
    .map((sentence) => sentence.trim())
    .filter(
      (sentence) =>
        (!hasPlan && SAYS_PLAN.test(sentence) && !NOT.test(sentence)) ||
        // "Stop it yourself in your UPI app" must say what, unless a plan does.
        (!hasPlan && may.length > 0 && SAYS_UPI.test(sentence) && SAYS_STOP.test(sentence) && !namesOne(sentence) && !/नहीं|\bnot\b|n['’]t\b|nahi/iu.test(sentence)) ||
        SAYS_YES_GIVEN.test(sentence) ||
        (SAYS_FAIL.test(sentence) && SAYS_TOMORROW.test(sentence)) ||
        (CLAIMS.some((claim) => claim.test(sentence)) && !LATER.test(sentence) && !NOT.test(sentence)) ||
        (advice.some((words) => words.test(sentence)) && !NOT.test(sentence)),
    );
}

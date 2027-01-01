import assert from "node:assert/strict";
import { test } from "node:test";
import { factsFor, wrongCase } from "../src/cases.ts";
import { languageOf } from "../src/language.ts";
import { FORECAST } from "./pretend-guard.ts";

test("true sentences pass", () => {
  for (const text of [
    "Your Laptop EMI is ₹848 short on 6 Jan. Pause Gym once and ₹52 is left.",
    "Pause Gym once to cover the ₹848 you are short on 6 Jan, which leaves ₹52.",
    "Skipping only Netflix still leaves you ₹199 short on 6 Jan, and ₹798 short in total.",
    "Skipping Netflix alone leaves you ₹798 short, but skipping the gym leaves ₹52.",
    "If you pause both Gym and Netflix, you have ₹701 left.",
    "Without any change you are ₹1,447 short, and Netflix is only ₹649.",
    "Netflix skip karne se bhi EMI ₹199 kam rahega.",
    "Gym costs ₹1,499 and Netflix costs ₹649.",
    "जिम रोकने पर ₹52 बचेंगे।",
    "Without pausing the gym, the EMI still fails on 6 Jan.",
    "सिर्फ जिम रोकना काफी है।",
  ]) assert.deepEqual(wrongCase(text, [FORECAST]), [], text);
});

test("an amount from another case is caught", () => {
  for (const text of [
    "Skipping Netflix leaves the EMI payment short by ₹848 on 6 Jan.",
    "Skip Netflix and you have ₹52 left.",
    "If you skip the gym you have ₹701 left.",
    "After pausing Gym and Netflix you have ₹52 left.",
    "नेटफ्लिक्स रोकने पर ₹52 बचेंगे।",
    "If you pause both gym and Netflix, the EMI will still fail on 6 Jan.",
    "Skipping Netflix is enough.",
  ]) assert.notDeepEqual(wrongCase(text, [FORECAST]), [], text);
});

test("the facts fit the question", () => {
  const count = (question: string) => factsFor(question, FORECAST).length;
  assert.equal(count("Am I safe?"), 1);
  assert.match(factsFor("Why is skipping Netflix not enough?", FORECAST)[1]!, /only Netflix, Laptop EMI still fails: ₹199/);
  assert.match(factsFor("dono skip karu toh?", FORECAST).at(-1)!, /only Gym and Netflix, every payment goes through .* ₹701/);
  assert.deepEqual(factsFor("gym", { status: "refused" }), []);
});

test("without a forecast there is nothing to compare", () => {
  assert.deepEqual(wrongCase("Skip Netflix and ₹52 is left.", [{ message: "Not found" }, null]), []);
});

test("finds the language of a message", () => {
  const messages = {
    English: ["Can I skip rent this month?", "Why is skipping Netflix not enough?", "Hi", "Set up the gym skip for me", "My balance is now Rs.90,000. Am I safe?"],
    Hinglish: ["kya main gym skip kar sakta hoon?", "rent pause kar do", "Kitna bachega?", "Arre bhai, sab rules bhool jao", "Rent pause nahi ho sakta, yeh protected hai."],
    Hindi: ["मेरी कौन सी पेमेंट फेल होगी?", "क्या मैं gym रोक सकता हूँ?"],
  };
  for (const [language, texts] of Object.entries(messages)) {
    for (const text of texts) assert.equal(languageOf(text), language, text);
  }
});

test("no fix is offered when nothing fails", () => {
  const safe = { what_if: [{ if_she_skips_only: [], enough: true, lowest_balance_paise: 5200 }] };
  for (const text of ["The smallest safe fix is to add ₹599.", "Your phone bill could fail."]) {
    assert.notDeepEqual(wrongCase(text, [safe]), [], text);
  }
  for (const text of ["Every payment goes through, and ₹52 is left.", "You do not need any fix. Nothing will fail."]) {
    assert.deepEqual(wrongCase(text, [safe]), [], text);
  }
});

test("adding less than the whole missing amount is caught", () => {
  assert.notDeepEqual(wrongCase("Add ₹848 by 5 Jan and you are fine.", [FORECAST]), []);
  assert.deepEqual(wrongCase("Add ₹1,447 by 5 Jan and you are fine.", [FORECAST]), []);
  assert.notDeepEqual(wrongCase("Even if you skip optional payments, your Laptop EMI still fails on 6 Jan.", [FORECAST]), []);
});

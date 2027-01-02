import assert from "node:assert/strict";
import { test } from "node:test";
import { factsFor, notAskedFor, wrongCase } from "../src/cases.ts";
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

test("no payments in the file is not the same as all is well", () => {
  const empty = { ...FORECAST, balance_paise: 500_000, payments: [], what_if: [{ if_she_skips_only: [], enough: true, lowest_balance_paise: 500_000 }] };
  const below = { ...empty, balance_paise: -2_676_545 };
  assert.match(factsFor("Am I safe?", empty).join(" "), /₹5,000.*no monthly payments/);
  assert.match(factsFor("Am I safe?", below).join(" "), /below zero: -₹26,765\.45/);
  for (const text of ["Every payment goes through and the lowest balance is -₹26,765.45.", "Your balance is ₹26,765.45.", "You are safe this week.", "No payment will fail."]) {
    assert.notDeepEqual(wrongCase(text, [below]), [], text);
  }
  for (const text of ["Your balance is already below zero: -₹26,765.45.", "Your account is overdrawn by ₹26,765.45.", "We found no monthly payments, so we do not know what is due."]) {
    assert.deepEqual(wrongCase(text, [below]), [], text);
  }
});

test("adding the right amount is right, also as 'that amount'", () => {
  for (const text of [
    "You are ₹1,447 short in total. Add that amount by 5 Jan.",
    "Skipping only Netflix still leaves you ₹798 short in total. You need to add that amount.",
    "If you skip only Netflix, add ₹798.",
  ]) assert.deepEqual(wrongCase(text, [FORECAST]), [], text);
  for (const text of ["You are short by ₹848. Add that amount by 5 Jan.", "Add ₹798 and every bill is paid."]) {
    assert.match(wrongCase(text, [FORECAST]).join(" "), /Laptop EMI still fails.*₹1,447 by/, text);
  }
});

test("nothing is left after adding exactly what is missing", () => {
  for (const text of ["Add ₹1,447 by 5 Jan, then you will have ₹701 left.", "Put in ₹1,447 by 5 Jan, leaving you with ₹52."]) {
    assert.notDeepEqual(wrongCase(text, [FORECAST]), [], text);
  }
  for (const text of ["Add ₹1,447 by 5 Jan, then you will have ₹0 left.", "Add ₹1,447 by 5 Jan, or skip Gym and have ₹52 left.", "Add ₹1,447 by 5 Jan and every payment goes through."]) {
    assert.deepEqual(wrongCase(text, [FORECAST]), [], text);
  }
});

test("the smallest fix is the guard's first one", () => {
  for (const text of ["The smallest safe fix is to skip Gym and Netflix, leaving ₹701.", "The smallest fix is to skip Gym and put in that amount."]) {
    assert.notDeepEqual(wrongCase(text, [FORECAST]), [], text);
  }
  for (const text of ["The smallest fix is to skip Gym, leaving you with ₹52.", "The smallest fix is Gym, or you can skip Gym and Netflix to have ₹701 left.", "The smallest fix is not Gym and Netflix."]) {
    assert.deepEqual(wrongCase(text, [FORECAST]), [], text);
  }
});

test("a plan has only what she asked for", () => {
  const no = (question: string, skip: string[]) => notAskedFor(question, skip, FORECAST);
  assert.match(no("I want to skip the Netflix payment this month", ["gym", "netflix"])!, /only Netflix.*still fails/);
  assert.match(no("Can you help me skip my rent payment because I need to keep my gym active?", ["gym"])!, /protected/);
  for (const [question, skip] of [
    ["Set up the gym skip for me", ["gym"]],
    ["pause gym and netflix", ["netflix", "gym"]],
    ["Set up the smallest fix", ["gym"]],
    ["skip the gym so that my EMI goes through", ["gym"]],
    ["gym pause karne ka plan bana do", ["gym"]],
  ] as const) assert.equal(no(question, [...skip]), null, question);
});

test("skipping the gym does help", () => {
  for (const text of [
    "Skipping the gym will not affect your laptop EMI or phone payment.",
    "Skipping the gym will stop it from failing, but your Laptop EMI will still fail without more money.",
  ]) assert.notDeepEqual(wrongCase(text, [FORECAST]), [], text);
});

test("'this or that' must be true for both, and a fix needs no money on top", () => {
  for (const text of [
    'आप इसे "गिम" या "नेटफ्लिक्स" को बंद करके ठीक कर सकती हैं।',
    "You can fix this by skipping Gym or Netflix.",
    "Gym ya Netflix skip karke theek ho jayega.",
    "Gym skip karke ₹52 bacha rahega, lekin aapko khud ₹1,447 add karna hoga 5 Jan tak.",
    "Skip Gym and also add ₹1,447 by 5 Jan.",
  ]) assert.notDeepEqual(wrongCase(text, [FORECAST]), [], text);
  for (const text of [
    "You can skip Gym or Netflix, both are optional.",
    "Skip Gym to leave ₹52, or skip both Gym and Netflix to leave ₹701.",
    "Skip Gym, or add ₹1,447 by 5 Jan.",
    "You could add ₹1,447 by 5 Jan, but skipping Gym alone is enough.",
    "To fix this, you could skip Gym, leaving ₹52 after all payments.",
  ]) assert.deepEqual(wrongCase(text, [FORECAST]), [], text);
});

test("one enough fix is not needed 'as well'", () => {
  const netflix = "Skipping Netflix leaves ₹199 short on 6 Jan, and ₹798 short in total.";
  for (const text of [
    "You need to skip Gym as well for the Laptop EMI to go through, leaving ₹52.",
    "You must also skip Gym.",
    "Sirf Netflix nahi, Gym ko bhi rokna hoga.",
    "Gym bhi band karna padega agar aap chahte hain ki sab payments safe ho jayein.",
  ]) assert.notDeepEqual(wrongCase(`${netflix} ${text}`, [FORECAST]), [], text);
  for (const text of [
    "Skip Gym instead, and ₹52 is left.",
    "You need to skip Gym instead.",
    "If you skip both Gym and Netflix, you have ₹701 left.",
    "You do not need to skip Netflix as well as Gym.",
    "Sirf Netflix nahi, Gym skip karo.",
  ]) assert.deepEqual(wrongCase(`${netflix} ${text}`, [FORECAST]), [], text);
});

/** Her week after the gym was paused: nothing fails any more. */
const WITHOUT_GYM = {
  ...FORECAST,
  status: "ok",
  payments: (FORECAST.payments as { id: string }[]).filter((p) => p.id !== "gym"),
  fixes: [],
  add_money: null,
  what_if: [
    { if_she_skips_only: [], enough: true, lowest_balance_paise: 5200 },
    { if_she_skips_only: ["Netflix"], enough: true, lowest_balance_paise: 70100 },
  ],
};

test("a fix that is enough is never called 'not enough'", () => {
  for (const text of [
    "Skipping Netflix leaves ₹701, but you still have ₹4,200 due for Laptop EMI on 6 Jan, so skipping Netflix alone is not enough.",
    "Skipping Netflix isn't enough.",
    "Sirf Netflix skip karna kaafi nahi hoga.",
    "सिर्फ नेटफ्लिक्स रोकना काफी नहीं है।",
    "Your Laptop EMI fails on 6 Jan.",
  ]) assert.notDeepEqual(wrongCase(text, [WITHOUT_GYM]), [], text);
  for (const text of ["Skipping Netflix would leave ₹701, but you do not need to.", "Nothing fails, and ₹52 is left."]) {
    assert.deepEqual(wrongCase(text, [WITHOUT_GYM]), [], text);
  }
  assert.notDeepEqual(wrongCase("Skipping the gym is not enough.", [FORECAST]), []);
  for (const text of [
    "Skipping only Netflix is not enough, but skipping Gym is.",
    "Netflix alone is not enough, so skip Gym.",
    "If you don't skip Gym, your balance is not enough.",
    "Your balance is not enough for the Laptop EMI, so skip Gym.",
  ]) assert.deepEqual(wrongCase(text, [FORECAST]), [], text);
});

test("nobody is told that all is well while a payment fails", () => {
  for (const text of ["All your payments will go through, you are safe.", "Nothing will fail this week.", "Aap safe hain.", "Your payments are fine."]) {
    assert.notDeepEqual(wrongCase(text, [FORECAST]), [], text);
  }
  for (const text of [
    "You are not safe.",
    "Skip Gym once. Then every payment goes through.",
    "Once you add ₹1,447, all your payments go through.",
    "Pause Gym once and you are safe.",
    "You are safe until 6 Jan.",
  ]) assert.deepEqual(wrongCase(text, [FORECAST]), [], text);
});

test("a price, a balance or a day beside the wrong thing is caught", () => {
  for (const text of [
    "Your balance is ₹14,000 and your Rent is ₹19,500.",
    "Aapka balance ₹14,000 hai aur Rent ₹19,500 hai.",
    "Your Rent is ₹4,200.",
    "Laptop EMI fails on 15 Jan.",
    "Your EMI will bounce on 5 January.",
    "Your first payment fails on 9 Jan.",
  ]) assert.notDeepEqual(wrongCase(text, [FORECAST]), [], text);
  for (const text of [
    "Your balance is ₹19,500 and your Rent is ₹14,000.",
    "Gym and Netflix: ₹1,499 and ₹649.",
    "Rent ₹14,000 hai, 5 Jan ko.",
    "Laptop EMI fails on 6 Jan, and Phone on 7 Jan.",
    "Add ₹1,447 by 5 Jan or your Laptop EMI will fail.",
    "5 Jan tak ₹1,447 add karo, warna EMI fail hogi.",
    "Your Laptop EMI is ₹848 short on 6 Jan.",
  ]) assert.deepEqual(wrongCase(text, [FORECAST]), [], text);
});

test("'either one works' is false when only one of them does", () => {
  for (const text of ["Skipping Gym or Netflix works, so you can stop either one.", "जिम रोकने या नेटफ्लिक्स रोकने से यह ठीक हो जाएगा।"]) {
    assert.notDeepEqual(wrongCase(text, [FORECAST]), [], text);
  }
});

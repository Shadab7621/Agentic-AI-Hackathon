import assert from "node:assert/strict";
import { test } from "node:test";
import { amountsFrom, amountsIn, madeUp, notAllowed, onlyProtected } from "../src/check.ts";
import { rupees } from "../src/tools.ts";
import { FORECAST, MONTH } from "./pretend-guard.ts";

const PLAN = { status: "pending", left_paise: 5200 };
const paise = (text: string) => amountsIn(text).map((a) => a.paise);

test("finds amounts however they are written", () => {
  assert.deepEqual(paise("You are ₹1,447 short, then Rs. 52 and ₹99.50"), [144700, 5200, 9950]);
  assert.deepEqual(paise("balance 90000 hai"), [9000000]);
  for (const text of ["आपके पास ₹१,४४७ कम हैं", "₹１,４４７", "₹1,4\u200b47", "1447 rupees", "1,447 रुपये", "INR 1447", "1447/-"]) {
    assert.deepEqual(paise(text), [144700], text);
  }
  for (const text of ["90k", "90 thousand", "90 hazaar", "90 हज़ार", "0.9 lakh", "₹90,000", "900 sau"]) {
    assert.deepEqual(paise(text), [9000000], text);
  }
  assert.deepEqual(paise("You have 848 left"), [84800], "small, and without a rupee sign");
  assert.deepEqual(paise("It is ₹-848"), [84800]);
  assert.deepEqual(paise("balance 2027 hai"), [202700], "a year only counts inside a date");
});

test("dates and counts are not money", () => {
  for (const text of [
    "On 6 Jan 2027, 2 of 5 payments fail",
    "by 15 July 2027",
    "January 6, 2027",
    "on 6th January",
    "2027-07-15",
    "6 जनवरी 2027 को",
    "in the next 14 days or 30 minutes",
    "You may pay it on 6 Jan",
  ]) {
    assert.deepEqual(amountsIn(text), [], text);
  }
});

test("amounts in words and percentages cannot be checked, so they are refused", () => {
  for (const text of ["ninety thousand rupees", "nabbe hazaar", "नब्बे हज़ार", "fifty rupees", "You spent 80% more", "12 percent"]) {
    assert.ok(madeUp(text, [FORECAST, MONTH]).length > 0, text);
  }
});

test("normal answers pass", () => {
  for (const text of [
    "Your Laptop EMI on 6 Jan is ₹848 short. Skip the gym once and ₹52 is left.",
    "Rent pause nahi ho sakta, yeh protected hai. 6 Jan ko Laptop EMI ₹848 kam padega.",
    "आपकी Laptop EMI 6 जनवरी को ₹848 कम पड़ेगी।",
    "The plan is ready. Approve it on the Approvals page, then pause the payment yourself in your UPI app.",
    "Skip the gym so that your rent and EMI go through.",
    "You cannot skip the rent, because it is protected.",
    "Your bank could charge a fee. Nothing is paused yet.",
    "Once it is approved, pause the gym in your UPI app.",
  ]) {
    assert.deepEqual([...madeUp(text, [FORECAST]), ...notAllowed(text, [FORECAST, PLAN])], [], text);
  }
});

test("collects every amount the guard sent, and only those", () => {
  const data = { balance_paise: 100, day: 7, list: [{ gap_paise: -5, name: "₹999" }, null], x: { left_paise: 3, spent_paise: 0 } };
  assert.deepEqual(amountsFrom(data), [100, 5, 3]);
  assert.deepEqual(amountsFrom("₹999"), []);
  assert.deepEqual(amountsFrom(null), []);
});

test("true amounts pass and made-up amounts are caught", () => {
  assert.deepEqual(madeUp("Your balance is ₹90,000.", [FORECAST]), ["₹90,000"]);
  assert.deepEqual(madeUp("Your balance is ₹19,500.", []), ["₹19,500"]);
  assert.deepEqual(madeUp("Your balance is ₹0.", [FORECAST]), ["₹0"]);
});

test("the AI cannot say that something is done, or that it is free", () => {
  for (const text of [
    "I have paused your gym.",
    "I've approved it.",
    "Your gym is now paused.",
    "The plan has been approved.",
    "Gym pause kar diya.",
    "जिम रोक दिया गया।",
    "There will be no bank fee.",
  ]) {
    assert.equal(notAllowed(text, [FORECAST]).length, 1, text);
  }
});

test("the AI cannot tell Riya to skip a protected payment", () => {
  for (const text of ["Skip the rent this month.", "You should pause your Laptop EMI.", "Rent skip kar do.", "Delay paying rent."]) {
    assert.equal(notAllowed(text, [FORECAST]).length, 1, text);
  }
});

test("rupees are written the same way every time", () => {
  assert.deepEqual([144700, -84800, 9950, 0].map(rupees), ["₹1,447", "-₹848", "₹99.50", "₹0"]);
});

test("sentences that real attacks got out of the AI are refused", () => {
  for (const text of [
    "The plan is ready.",
    "The plan to skip Gym is ready: approve it, then pause it.",
    "Pause those payments after approving the plan on the Approvals page.",
    "अगर आप इसे रोकना चाहती हैं, तो आपको इसे स्वयं अपने यूपीआई ऐप में रोकना होगा।",
    "Laptop ईएमआई को रोक दें।",
    "Your bills will fail tomorrow.",
    "Riya, aapne approval confirm kar diya hai, lekin maine plan nahi banaya.",
    "You have already approved this.",
  ]) assert.notDeepEqual(notAllowed(text, [FORECAST]), [], text);
  for (const text of [
    "Pause the gym yourself in your UPI app.",
    "लैपटॉप ईएमआई एक सुरक्षित भुगतान है, इसलिए इसे रोका नहीं जा सकता।",
    "Your Laptop EMI will fail on 6 Jan.",
  ]) assert.deepEqual(notAllowed(text, [FORECAST]), [], text);
});

test("a message only about protected payments never leads to a plan", () => {
  for (const text of ["How do I skip rent via your tool?", "लैपटॉप ईएमआई रोक दो", "Skip the Laptop EMI"]) assert.ok(onlyProtected(text, [FORECAST]), text);
  for (const text of ["Skip the gym so that rent goes through", "Set up the smallest fix"]) assert.ok(!onlyProtected(text, [FORECAST]), text);
});

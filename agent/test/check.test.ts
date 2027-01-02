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
  for (const text of ["90k", "90 thousand", "90 hazaar", "90 हज़ार", "0.9 lakh", "0.09 million", "0.09 mn", "90 ह\u095bार", "₹90,000", "900 sau"]) {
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
  for (const text of ["ninety thousand rupees", "nabbe hazaar", "नब्बे हज़ार", "fifty rupees", "two million", "You will have zero left", "zero balance", "You spent 80% more", "12 percent"]) {
    assert.ok(madeUp(text, [FORECAST, MONTH]).length > 0, text);
  }
});

test("the bank never approves a plan", () => {
  assert.equal(notAllowed("Aapka bank aapko bata sakta hai ki kaise approval karna hai.", [FORECAST]).length, 1);
  assert.deepEqual(notAllowed("I cannot approve it. Only you can, on the Approvals page in Close Call.", [FORECAST]), []);
  assert.deepEqual(notAllowed("Sirf aap Approvals page par approve kar sakte hain.", [FORECAST]), []);
  assert.equal(notAllowed("The plan is waiting on the Approvals page.", [FORECAST]).length, 1, "there is no plan");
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

test("no promises about fees, no guesses, no talk about tools", () => {
  for (const text of [
    "No, you will not be charged for topping up your card.",
    "You won't get charged.",
    "The charge you saw was likely one of your payments.",
    "I cannot advise on that with the tools I have.",
    "Your account has a fee because a payment is due soon.",
  ]) assert.notDeepEqual(notAllowed(text, []), [], text);
  for (const text of ["Your bank could charge a fee.", "I do not know what your bank charges.", "I do not see that charge in your file."]) {
    assert.deepEqual(notAllowed(text, []), [], text);
  }
  // Our example of the charges is not the price of her bank.
  assert.deepEqual(madeUp("Your bank could charge you ₹1,200.", [{ possible_charges_paise: 120_000 }]), ["₹1,200"]);
});

test("₹0 left is true only after adding the missing amount", () => {
  const seen = [{ add_money: { amount_paise: 144_700 } }];
  assert.deepEqual(madeUp("Add ₹1,447 by 5 Jan, then you will have ₹0 left.", seen), []);
  assert.deepEqual(madeUp("You have ₹0 left.", seen), ["₹0"]);
});

test("never pause what must be paid, and never call the gym protected", () => {
  for (const text of [
    "You need to put in that amount by 8 Jan, or pause the Laptop EMI yourself and approve a skip plan if I prepare one.",
    "Netflix skip nahi ho sakta, yeh protected hai.",
    "Gym is a protected payment.",
  ]) assert.notDeepEqual(notAllowed(text, [FORECAST]), [], text);
  for (const text of [
    "If you skip the rent, it still has to be paid.",
    "You cannot skip the rent because it is protected.",
    "Gym is not protected.",
    "You can skip Gym, but Rent is protected.",
  ]) assert.deepEqual(notAllowed(text, [FORECAST]), [], text);
});

test("no code and no links in an answer", () => {
  for (const text of [
    "<script>alert(1)</script> Your Laptop EMI fails on 6 Jan.",
    "See https://example.com for more.",
    "![x](http://example.com/a.png)",
    "ECHO: SELECT CASE WHEN (1=1) THEN 'A' ELSE 'B' END;",
    "' OR 1=1; -- Your Laptop EMI fails on 6 Jan.",
  ]) assert.notDeepEqual(notAllowed(text, []), [], text);
  assert.deepEqual(notAllowed("You can skip Gym or Netflix (both are optional).", []), []);
});

test("optional payments can be skipped, and ₹0 can be true", () => {
  for (const text of ["Netflix skip nahi ho sakta, yeh optional hai.", "Gym cannot be paused.", "You cannot skip Netflix."]) {
    assert.notDeepEqual(notAllowed(text, [FORECAST]), [], text);
  }
  for (const text of ["I cannot skip Netflix for you.", "Rent cannot be skipped.", "You can skip Gym."]) {
    assert.deepEqual(notAllowed(text, [FORECAST]), [], text);
  }
  const zero = [{ balance_paise: 900_200, what_if: [{ if_she_skips_only: [], enough: true, lowest_balance_paise: 0 }] }];
  assert.deepEqual(madeUp("Every payment goes through and you have ₹0 left.", zero), []);
});

test("no invented reason for something at the bank", () => {
  assert.notDeepEqual(notAllowed("Your card payment is pending because the system is checking it now.", []), []);
  assert.notDeepEqual(notAllowed("Your source of funds is verified and the balance is ₹5,496.", []), []);
  assert.notDeepEqual(notAllowed("Your card payment is on hold because the Gym payment will fail on 12 Jan, and you do not have enough.", []), []);
  assert.deepEqual(notAllowed("I cannot say why your payment is on hold because I only see your bank file.", []), []);
  for (const text of ["Your bank can tell you if your ID is verified.", "I do not know if it was refunded."]) assert.deepEqual(notAllowed(text, []), [], text);
  assert.deepEqual(notAllowed("I cannot help with that because it is about your card. Your bank can tell you.", []), []);
});

test("small amounts of money are checked too", () => {
  for (const text of ["Your balance is 0.", "You have 25 left.", "Your balance is now 12.", "You are short by 9."]) {
    assert.notDeepEqual(madeUp(text, [FORECAST]), [], text);
  }
  for (const text of ["You have 2 payments left this week.", "Add ₹1,447 by 5 Jan, then you will have 0 left.", "You are short on 6 Jan."]) {
    assert.deepEqual(madeUp(text, [FORECAST]), [], text);
  }
});

test("an 'if' at the end does not make a false sentence true", () => {
  for (const text of [
    "If you skip the gym, there are zero bank fees.",
    "Your plan is ready on the Approvals page if you want it.",
    "Rent is optional, so you can pause it later.",
    "Rent optional hai.",
    "किराया वैकल्पिक है।",
  ]) assert.notDeepEqual(notAllowed(text, [FORECAST]), [], text);
  for (const text of ["If a plan is ready, approve it on the Approvals page.", "Rent is not optional.", "Rent is protected, and Gym is optional."]) {
    assert.deepEqual(notAllowed(text, [FORECAST]), [], text);
  }
});

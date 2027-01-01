import assert from "node:assert/strict";
import { test } from "node:test";
import { amountsFrom, amountsIn, madeUp } from "../src/check.ts";
import { FORECAST } from "./pretend-guard.ts";

test("finds amounts however they are written", () => {
  assert.deepEqual(amountsIn("You are ₹1,447 short, then Rs. 52 and ₹99.50"), [144700, 5200, 9950]);
  assert.deepEqual(amountsIn("balance 90000 hai"), [9000000]);
  assert.deepEqual(amountsIn("आपके पास ₹१,४४७ कम हैं"), [144700]);
});

test("dates and counts are not money", () => {
  assert.deepEqual(amountsIn("On 6 Jan 2027, 2 of 5 payments fail"), []);
});

test("collects every amount the guard sent, and only those", () => {
  const data = { balance_paise: 100, day: 7, list: [{ gap_paise: -5, name: "₹999" }, null], x: { left_paise: 3 } };
  assert.deepEqual(amountsFrom(data), [100, 5, 3]);
  assert.deepEqual(amountsFrom("₹999"), []);
  assert.deepEqual(amountsFrom(null), []);
});

test("true amounts pass and made-up amounts are caught", () => {
  assert.deepEqual(madeUp("The EMI is ₹848 short. Skip the gym and ₹52 is left.", [FORECAST]), []);
  assert.deepEqual(madeUp("Your balance is ₹90,000.", [FORECAST]), [9000000]);
  assert.deepEqual(madeUp("Your balance is ₹19,500.", []), [1950000]);
});

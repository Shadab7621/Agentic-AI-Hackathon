import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { previewForecast } from '../src/lib/forecast.ts';
import { CEDAR_POLICY_SNIPPET, INITIAL_FORECAST } from '../src/lib/mock-data.ts';
import { canPause } from '../src/lib/week.ts';
import { normalizeDate, parseBankSms, parseStatementCsv, toPaise } from '../src/lib/parsers.ts';

const file = (name: string) => readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8');

test("Riya's file adds up", () => {
  const { payload, data_check, warnings } = parseStatementCsv(file('demo-data/riya-statement.csv'));
  assert.deepEqual([payload.opening_paise, payload.closing_paise, payload.rows.length], [3155300, 1950000, 61]);
  assert.deepEqual([data_check, warnings], ['ok', []]);
});

test('amounts are read, or refused, but never turned into zero', () => {
  for (const [text, paise] of [['1,499.00', 149900], ['₹ 1,499', 149900], ['(1,499)', -149900], ['1,499.5 Dr', -149950], ['1,499 Cr', 149900], ['', 0], ['-', 0], ['-20', -2000]] as const) {
    assert.equal(toPaise(text), paise, text);
  }
  for (const text of ['abc', '1.2.3', '1e9', 'NaN', '99999999999999999999']) assert.equal(toPaise(text), null, text);
});

test('dates', () => {
  for (const text of ['2026-12-04', '04-12-2026', '4/12/26', '04 Dec 2026', '04-Dec-26', '04Dec26', '2026-12-04 11:30:55', '04/12/2026 12:12:52 PM', '2026-12-04T09:00']) {
    assert.equal(normalizeDate(text), '2026-12-04', text);
  }
  for (const text of ['31-02-2026', '2026-13-01', 'yesterday', '', '04 Foo 2026']) assert.equal(normalizeDate(text), null, text);
});

test('a file without balances is not called OK', () => {
  const r = parseStatementCsv('Date,Description,Debit,Credit\n04-12-2026,Gym,1499,\n');
  assert.deepEqual([r.data_check, r.payload.opening_paise, r.payload.closing_paise], ['not_checked', null, null]);
});

test('a real-looking bank file: text on top, newest first, Dr and Cr, new line in a cell', () => {
  const r = parseStatementCsv(
    'HDFC BANK,,,,\nAccount,XX4821,,,\nTxn Date,Narration,Withdrawal Amt.,Deposit Amt.,Closing Balance\n' +
      '05/12/26,"UPI-RENT\nDEC","14,000.00",,"500.00 Cr"\n04/12/26,"NEFT-CLIENT, MUMBAI",,"10,000.00","14,500.00 Cr"\n',
  );
  assert.deepEqual([r.payload.opening_paise, r.payload.closing_paise, r.data_check], [450000, 50000, 'ok']);
  assert.deepEqual(r.payload.rows.map((x) => x.date), ['2026-12-04', '2026-12-05']);
});

test('one amount column, with Cr or Dr next to it', () => {
  for (const [head, out, into] of [['Cr/Dr', 'DR', 'CR'], ['Type', 'Debit', 'Credit'], ['Debit/Credit', 'D', 'C']]) {
    const { payload, data_check } = parseStatementCsv(`Txn Date,Description,${head},Transaction Amount(INR),Available Balance(INR)\n01/12/2026 10:00 AM,Rent,${out},"14,000.00","6,000.00"\n02/12/2026 11:00 AM,Client,${into},500,"6,500.00"`);
    assert.deepEqual(payload.rows.map((r) => [r.amount_paise, r.direction]), [[1400000, 'debit'], [50000, 'credit']], head);
    assert.deepEqual([payload.opening_paise, data_check], [2000000, 'ok'], head);
  }
  // Without the side we would have to guess, so the row is left out and reported.
  const unsure = parseStatementCsv('Date,Description,Cr/Dr,Amount\n01/12/2026,Rent,DR,100\n02/12/2026,Shop,?,200');
  assert.deepEqual([unsure.payload.rows.length, unsure.warnings.length], [1, 1]);
  assert.throws(() => parseStatementCsv('Date,Description,Amount\n01/12/2026,Rent,100'));
});

test('rows we cannot read are reported', () => {
  const r = parseStatementCsv('date,description,debit,credit,balance\n04-12-2026,A,10,,90\nsoon,B,10,,80\n05-12-2026,C,ten,,70\n');
  assert.equal(r.payload.rows.length, 1);
  assert.equal(r.warnings.length, 2);
  assert.throws(() => parseStatementCsv('a,b\n1,2'), /columns/);
  assert.throws(() => parseStatementCsv(''), /empty/);
});

test("Riya's messages", () => {
  const r = parseBankSms(file('demo-data/sample-sms.txt'));
  assert.deepEqual(r.rows.map((x) => [x.date, x.amount_paise, x.direction]), [
    ['2026-12-04', 149900, 'debit'],
    ['2026-12-05', 1400000, 'debit'],
    ['2026-12-09', 1450000, 'credit'],
    ['2026-12-16', 1380000, 'debit'],
    ['2026-12-29', 64500, 'debit'],
  ]);
  assert.equal(r.detected_balance_paise, 2085000);
  assert.equal(r.rows[0].description, 'UPI/IronPulse Gym Mumbai');
});

test('the balance is never read as the payment', () => {
  const r = parseBankSms('Avl Bal Rs 50,000. Rs 200 debited on 04-Dec-26 at Chai Point');
  assert.deepEqual([r.rows[0].amount_paise, r.detected_balance_paise], [20000, 5000000]);
  const other = parseBankSms('Your A/c is debited by Rs.849.00 on 04Dec26 to NETFLIX. Bal: INR 900');
  assert.deepEqual([other.rows[0].amount_paise, other.rows[0].direction, other.rows[0].description], [84900, 'debit', 'NETFLIX']);
});

test('messages without a date, or about the future, are left out', () => {
  const lines = ['Rs 200 debited at Chai Point', 'Rs 649 will be debited on 04-12-2026 for Netflix', 'OTP 1234 for Rs 200 paid on 04-12-2026', 'Hello'];
  const r = parseBankSms(lines.join('\n'));
  assert.deepEqual([r.rows, r.unmatched_lines], [[], lines]);
});

test('words such as "due" and "request" do not hide a real payment', () => {
  const r = parseBankSms(
    'Rs 4,200 debited on 05-12-2026 for EMI due on 05-12-2026\nAs per your request Rs 500 debited on 06-12-2026 at Chai Point\n' +
      'Payment request of Rs 900 received from Zomato on 07-12-2026\nRs 900 requested by Zomato on 07-12-2026 will be debited if you approve',
  );
  assert.deepEqual(r.rows.map((x) => [x.date, x.amount_paise, x.direction]), [['2026-12-05', 420000, 'debit'], ['2026-12-06', 50000, 'debit']]);
  assert.equal(r.unmatched_lines.length, 2);
});

test('the newest balance, whichever message comes first', () => {
  const day = ['Rs 200 debited on 04-12-2026 at Shop. Bal Rs 800', 'Rs 300 debited on 04-12-2026 at Cafe. Bal Rs 500', 'Rs 100 credited on 04-12-2026 by NEFT. Bal Rs 600'];
  assert.equal(parseBankSms(day.join('\n')).detected_balance_paise, 60000);
  assert.equal(parseBankSms([...day].reverse().join('\n')).detected_balance_paise, 60000);
  const before = 'Rs 50 debited on 03-12-2026 at Shop. Bal Rs 1000';
  assert.equal(parseBankSms([before, ...day].join('\n')).detected_balance_paise, 60000);
  assert.equal(parseBankSms([before, ...day].reverse().join('\n')).detected_balance_paise, 60000);
});

test('money that is taken back is money out', () => {
  const r = parseStatementCsv('date,description,debit,credit,balance\n04-12-2026,NEFT IN,,500,1500\n05-12-2026,NEFT IN reversed,,-500,1000\n');
  assert.deepEqual([r.data_check, r.total_credits_paise, r.total_debits_paise], ['ok', 50000, 50000]);
});

test('"opening balance" in the name of a payment does not hide it', () => {
  const r = parseStatementCsv('date,description,debit,credit,balance\n01-12-2026,Opening Balance,,1000,1000\n04-12-2026,UPI/opening balance shop,200,,800\n05-12-2026,Cafe,100,,oops\n');
  assert.deepEqual([r.payload.opening_paise, r.payload.rows.length], [100000, 2]);
  assert.match(r.warnings.join(), /could not read the balance "oops"/);
});

test('a payment can be paused on the page exactly when the guard allows it', () => {
  const levels = ['protected', 'important', 'optional'] as const;
  assert.deepEqual(levels.map((level) => canPause({ ...INITIAL_FORECAST.payments[0], level })), [false, true, true]);
});

test('the preview does the same sums as the guard', () => {
  const gym = previewForecast(INITIAL_FORECAST, ['gym']);
  assert.deepEqual([gym.status, gym.total_short_paise, gym.payments.at(-1)!.balance_after_paise], ['safe', 0, 5200]);
  const netflix = previewForecast(INITIAL_FORECAST, ['netflix']);
  assert.deepEqual([netflix.status, netflix.total_short_paise], ['at_risk', 79800]);
  const gap = { ...INITIAL_FORECAST, data_check: { result: 'gap' as const, gap_paise: 5 } };
  assert.equal(previewForecast(gap, ['gym']).status, 'not_checked');
  const below = previewForecast({ ...INITIAL_FORECAST, balance_paise: -50_000 }, INITIAL_FORECAST.payments.map((p) => p.id));
  assert.deepEqual([below.status, below.total_short_paise], ['at_risk', 50_000]);
});

test('the sample week is exactly what the guard sends', () => {
  assert.deepEqual(INITIAL_FORECAST, JSON.parse(file('guard/tests/data/riya_forecast.json')));
});

test('the rules on the Rules page are the real rules', () => {
  const real = file('guard/rules/rules.cedar').replace(/\r\n/g, '\n');
  for (const rule of CEDAR_POLICY_SNIPPET.split('\n\n')) assert.ok(real.includes(rule), rule);
});

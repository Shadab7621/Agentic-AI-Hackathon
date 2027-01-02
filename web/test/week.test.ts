import assert from 'node:assert/strict';
import { test } from 'node:test';
import { INITIAL_FORECAST as RIYA } from '../src/lib/mock-data.ts';
import { dayName, daysOf, depthOf, heightOf, listOf, lowestLeft, scaleOf, withChoice } from '../src/lib/week.ts';

const balances = (skip: string[], addPaise = 0) => daysOf(withChoice(RIYA, { skip, addPaise }), skip).map((d) => d.balance / 100);

test("Riya's five days, with every choice", () => {
  assert.deepEqual(daysOf(RIYA).map((d) => d.label), ['Today', 'Mon 4', 'Tue 5', 'Wed 6', 'Thu 7']);
  assert.deepEqual(balances([]), [19500, 17352, 3352, -848, -1447]);
  assert.deepEqual(balances(['gym']), [19500, 18851, 4851, 651, 52]);
  assert.deepEqual(balances(['netflix']), [19500, 18001, 4001, -199, -798]);
  assert.deepEqual(balances(['gym', 'netflix']), [19500, 19500, 5500, 1300, 701]);
  assert.deepEqual(balances([], 144700), [20947, 18799, 4799, 599, 0]);
});

test('added money stops the failures, and the lowest balance is right', () => {
  const f = withChoice(RIYA, { skip: [], addPaise: 144700 });
  assert.deepEqual([f.total_short_paise, f.first_failure, f.payments.some((p) => p.fails)], [0, null, false]);
  assert.equal(lowestLeft(withChoice(RIYA, { skip: ['gym'], addPaise: 0 })), 5200);
});

test('small balances are drawn to scale and big ones are cut', () => {
  const s = scaleOf(daysOf(RIYA).map((d) => d.balance), 144700);
  assert.deepEqual([s.limit, s.cut], [500000, true]);
  assert.ok(Math.abs(heightOf(335200, s) / heightOf(167600, s) - 2) < 1e-9);
  assert.ok(heightOf(1950000, s) > heightOf(1735200, s) && heightOf(9e9, s) === 1);
  assert.ok(depthOf(-144700, s) > depthOf(-84800, s) && depthOf(-144700, s) <= 0.25);
});

test('other accounts also fit', () => {
  for (const list of [[0], [-5000], [100, 90, 80], [500000, -1, -2], [5, 4, -9000000], [0, 0]]) {
    const s = scaleOf(list);
    for (const b of list) {
      assert.ok(heightOf(b, s) >= 0 && heightOf(b, s) <= 1 && depthOf(b, s) >= 0 && depthOf(b, s) <= 0.25, JSON.stringify(list));
    }
  }
  assert.equal(scaleOf([100, 90, 80]).cut, false);
  assert.deepEqual(daysOf({ ...RIYA, payments: [] }).length, 1);
});

test('words', () => {
  assert.equal(dayName('2027-01-06', '2027-01-01'), 'Wednesday');
  assert.equal(dayName('2027-01-14', '2027-01-01'), '14 January');
  assert.deepEqual([[], ['a'], ['a', 'b'], ['a', 'b', 'c']].map(listOf), ['', 'a', 'a and b', 'a, b and c']);
});

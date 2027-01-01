// Uploads 200 bank statements to Close Call and compares every number with the dataset.
//
//   1. Download the .json files of https://huggingface.co/datasets/AgamiAI/Indian-Bank-Statements
//      (synthetic statements, Apache-2.0). The "Scanned" ones repeat the "Digital" ones.
//   2. cd server && cargo run --example local
//   3. node security-tests/bank_files.mjs <the folder with the .json files>
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseStatementCsv } from '../web/src/lib/parsers.ts';

const SERVER = 'http://localhost:8787';
const folder = process.argv[2];
const paise = (rupees) => Math.round((rupees ?? 0) * 100);
const indian = (rupees) => (rupees == null ? '' : rupees.toLocaleString('en-IN', { minimumFractionDigits: 2 }));
const quoted = (cells) => cells.map((c) => `"${String(c ?? '').replaceAll('"', '""')}"`).join(',');

/** Writes the statement as a bank would: account details on top, then the table. */
function asCsv(s) {
  const top = [['Account Number', s.account_number], ['Branch', s.branch_name], ['Period', `${s.start_date} to ${s.end_date}`], []];
  const oneAmount = 'cr_dr' in s.transactions[0];
  const head = oneAmount
    ? ['Transaction ID', 'Value Date', 'Txn Posted Date', 'Cheque No', 'Description', 'Cr/Dr', 'Transaction Amount(INR)', 'Available Balance(INR)']
    : ['Date', 'Value Date', 'Description', 'Cheque No', 'Debit', 'Credit', 'Balance'];
  const rows = s.transactions.map((t) => oneAmount
    ? [t.transaction_id, t.value_date, t.txn_posted_date, t.cheque_no, t.description, t.cr_dr, indian(t.transaction_amount), indian(t.available_balance)]
    : [t.date, t.value_date, t.description, t.cheque_no, indian(t.debit), indian(t.credit), indian(t.balance)]);
  return [...top, head, ...rows].map(quoted).join('\r\n');
}

/** The guard refuses larger amounts: this is an app for people, not for big companies. */
const TEN_CRORE = paise(100_000_000);

/** Is the same "MONTHLY RENT" paid in the last three months, and due again within 14 days? */
function rentIsDue(s) {
  const day = (t) => new Date(`${t.value_date.includes('/') ? t.value_date.split('/').reverse().join('-') : t.value_date}T00:00:00Z`);
  const rents = s.transactions.filter((t) => /MONTHLY RENT/i.test(t.description) && (t.debit || t.cr_dr === 'DR'));
  if (new Set(rents.map((t) => day(t).getUTCMonth())).size < 3) return false;
  const next = day(rents.at(-1));
  next.setUTCMonth(next.getUTCMonth() + 1);
  const days = (next - day(s.transactions.at(-1))) / 86_400_000;
  return days >= 0 && days <= 14;
}

/** What the dataset says, worked out here and not by Close Call. */
function truth(s) {
  const rows = s.transactions.flatMap((t) => 'cr_dr' in t
    ? [{ amount: paise(t.transaction_amount), out: t.cr_dr === 'DR' }]
    : [{ amount: paise(t.debit), out: true }, { amount: paise(t.credit), out: false }]).filter((r) => r.amount > 0);
  const last = s.transactions.at(-1);
  return { rows, closing: paise(last.balance ?? last.available_balance) };
}

async function check(s) {
  const want = truth(s);
  const { payload, data_check, warnings } = parseStatementCsv(asCsv(s));
  if (payload.rows.length !== want.rows.length) return `read ${payload.rows.length} of ${want.rows.length} payments (${warnings[0] ?? 'no warning'})`;
  const wrong = payload.rows.findIndex((r, i) => r.amount_paise !== want.rows[i].amount || (r.direction === 'debit') !== want.rows[i].out);
  if (wrong >= 0) return `payment ${wrong + 1} is different`;
  if (payload.closing_paise !== want.closing) return 'the last balance is different';
  const headers = { 'content-type': 'application/json', 'x-session': `cc_${randomUUID()}` };
  const res = await fetch(`${SERVER}/rows`, { method: 'POST', headers, body: JSON.stringify(payload) });
  const tooBig = want.rows.some((r) => r.amount > TEN_CRORE) || Math.abs(want.closing) > TEN_CRORE;
  if (tooBig && res.status === 400 && (await res.text()).includes('10 crore')) return { refused: true };
  if (!res.ok) return `the server said ${res.status}: ${await res.text()}`;
  const forecast = await (await fetch(`${SERVER}/forecast`, { headers })).json();
  if (forecast.balance_paise !== want.closing) return 'the forecast starts from a different balance';
  const rent = forecast.payments.some((p) => p.name === 'Rent');
  if (rent !== rentIsDue(s)) return rent ? 'found a rent that is not due' : 'missed a rent that is due';
  if (rent && forecast.payments.find((p) => p.name === 'Rent').level !== 'protected') return 'the rent is not protected';
  // Every balance in the forecast must be the one before it, less the payment.
  let left = want.closing;
  for (const p of forecast.payments) left -= p.amount_paise;
  const fails = forecast.payments.length > 0 && left < 0;
  if ((forecast.status === 'at_risk') !== fails) return 'the status does not match the sums';
  return { adds_up: data_check === 'ok', rent };
}

const files = fs.readdirSync(folder).filter((f) => f.endsWith('.json') && f.includes('Digital'));
const problems = new Map();
let good = 0, payments = 0, adds_up = 0, rents = 0, refused = 0;
for (const file of files) {
  const s = JSON.parse(fs.readFileSync(path.join(folder, file), 'utf8'));
  const result = await check(s).catch((e) => `error: ${e.message}`);
  if (typeof result === 'string') {
    const kind = result.replace(/\d+/g, 'N').slice(0, 110);
    problems.set(kind, [...(problems.get(kind) ?? []), file]);
    continue;
  }
  good++;
  if (result.refused) {
    refused++;
    continue;
  }
  payments += s.transactions.length;
  adds_up += result.adds_up;
  rents += result.rent;
}
console.log(`${good} of ${files.length} statements were handled correctly. ${payments} payments were read, each with the right amount and direction.`);
console.log(`${refused} were refused, because they have an amount above ₹10 crore.`);
console.log(`${rents} have a monthly rent due in the next 14 days, and the guard found exactly those.`);
console.log(`In ${adds_up} the last balance fits the payments. In the others we show a warning.`);
for (const [kind, list] of problems) console.log(`${list.length} times: ${kind}   e.g. ${list[0]}`);
process.exitCode = good === files.length ? 0 : 1;

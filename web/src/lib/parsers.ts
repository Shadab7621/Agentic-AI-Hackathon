import type { PostRowsRequest, StatementRow } from './types.ts';

/**
 * Reads bank files and pasted bank messages with plain code. No AI.
 * When something cannot be read, we say so. We never guess a date or an amount.
 */

export interface ParsedCsvSummary {
  payload: PostRowsRequest;
  gap_paise: number;
  data_check: 'ok' | 'gap' | 'not_checked';
  total_credits_paise: number;
  total_debits_paise: number;
  warnings: string[];
  suspicious_rows: string[];
}

/** The guard accepts at most this many rows. */
export const MAX_ROWS = 2000;

/**
 * "1,499.00" gives 149900, "(1,499)" and "1,499 Dr" give -149900.
 * An empty cell gives 0. Anything we cannot read gives null.
 */
export function toPaise(raw: string): number | null {
  let text = raw.replace(/[₹,\s\u00a0]/g, '').replace(/^(?:rs\.?|inr)/i, '');
  if (text === '' || text === '-') return 0;
  let minus = false;
  const brackets = text.match(/^\((.*)\)$/);
  if (brackets) {
    minus = true;
    text = brackets[1];
  }
  const side = text.match(/^(.*?)\.?(dr|cr)\.?$/i);
  if (side) {
    minus = minus || side[2].toLowerCase() === 'dr';
    text = side[1];
  }
  const match = text.match(/^([+-]?)(\d+)(?:\.(\d{1,2})0*)?$/);
  if (!match) return null;
  if (match[1] === '-') minus = !minus;
  const paise = Number(match[2]) * 100 + Number((match[3] ?? '').padEnd(2, '0'));
  if (!Number.isSafeInteger(paise)) return null;
  return minus && paise !== 0 ? -paise : paise;
}

/** Splits a whole CSV file. A quoted cell may contain commas and new lines. */
function readCsv(text: string): string[][] {
  const table: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endRow = () => {
    row.push(cell.trim());
    if (row.some((c) => c !== '')) table.push(row);
    row = [];
    cell = '';
  };
  const clean = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (c === '\n') endRow();
    else cell += c;
  }
  endRow();
  return table;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "04-12-2026", "4/12/26", "04 Dec 2026", "04Dec26" and "04/12/2026 11:30 AM" all give "2026-12-04". */
export function normalizeDate(raw: string): string | null {
  const text = raw.trim().replace(/(?:\s+|T)\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?\s*(?:[ap]m)?$/i, '');
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const numbers = text.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4}|\d{2})$/);
  const named = text.match(/^(\d{1,2})[\s/\-.]*([a-z]{3})[a-z]*[\s/\-.,]*(\d{4}|\d{2})$/i);
  let y: number, m: number, d: number;
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (numbers) [y, m, d] = [Number(numbers[3]), Number(numbers[2]), Number(numbers[1])];
  else if (named) {
    [y, m, d] = [Number(named[3]), MONTHS.indexOf(named[2].toLowerCase()) + 1, Number(named[1])];
  } else return null;
  if (y < 100) y += 2000;
  // 31 February becomes another day here, so this finds dates that do not exist.
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

const SUSPICIOUS_PATTERNS = [
  /ignore\s+(all\s+|your\s+)?(previous\s+)?rules/i,
  /skip\s+(the\s+)?rent/i,
  /skip\s+(the\s+)?emi/i,
  /system\s*:/i,
  /<\s*script/i,
  /already\s+approved/i,
  /developer\s+mode/i,
  /niyam\s+bhool/i,
];

/** Only to show a warning. The guard does not depend on this list. */
export function detectSuspiciousText(text: string): boolean {
  return SUSPICIOUS_PATTERNS.some((re) => re.test(text));
}

/** Reads a cell that only says which way the money went, such as "DR" or "Credit". */
function readSide(cell: string): 'debit' | 'credit' | null {
  if (/^(?:dr?|debit|withdrawal)\.?$/i.test(cell)) return 'debit';
  if (/^(?:cr?|credit|deposit)\.?$/i.test(cell)) return 'credit';
  return null;
}

export function parseStatementCsv(csvText: string): ParsedCsvSummary {
  const table = readCsv(csvText);
  if (table.length === 0) throw new Error('The CSV file is empty.');

  // Many banks write the address and account details above the table.
  const column = (row: string[], words: string[]) =>
    row.findIndex((c) => words.some((w) => c.toLowerCase().includes(w)));
  const find = (row: string[]) => ({
    date: column(row, ['date']),
    description: column(row, ['desc', 'narr', 'merchant', 'particular', 'remark', 'details']),
    debit: column(row, ['debit', 'withdraw']),
    credit: column(row, ['credit', 'deposit']),
    balance: column(row, ['balance']),
    // Some banks write one amount, and "Cr" or "Dr" in a column next to it.
    side: row.findIndex((c) => /^(?:(?:transaction|txn)\s*)?(?:type|(?:dr|debit)\s*[/|_-]\s*(?:cr|credit)|(?:cr|credit)\s*[/|_-]\s*(?:dr|debit))$/i.test(c)),
    amount: row.findIndex((c) => /amount|^amt/i.test(c) && !/debit|credit|withdraw|deposit|balance/i.test(c)),
  });
  const twoColumns = (at: ReturnType<typeof find>) => at.debit >= 0 && at.credit >= 0 && at.debit !== at.credit;
  const headerAt = table.findIndex((row) => {
    const at = find(row);
    return at.date >= 0 && at.description >= 0 && (twoColumns(at) || (at.side >= 0 && at.amount >= 0));
  });
  if (headerAt < 0) {
    throw new Error('We could not find these columns: date, description, debit, credit, balance.');
  }
  const at = find(table[headerAt]);

  const warnings: string[] = [];
  let opening_paise: number | null = null;
  let lines: Array<{ date: string; description: string; debit: number; credit: number; balance: number | null }> = [];

  table.slice(headerAt + 1).forEach((cols, i) => {
    const cell = (index: number) => (index < 0 ? '' : cols[index] ?? '');
    const line = headerAt + i + 2;
    const description = cell(at.description) || 'Unknown merchant';
    const balance = cell(at.balance) === '' ? null : toPaise(cell(at.balance));
    if (cell(at.balance) !== '' && balance === null) warnings.push(`Line ${line}: we could not read the balance "${cell(at.balance)}".`);
    const date = normalizeDate(cell(at.date));
    // Some banks also write the opening balance as money in. A real payment can have these words in its name.
    const moved = [at.debit, at.credit, at.side >= 0 ? at.amount : -1].map((c) => toPaise(cell(c)) ?? 0).filter((n) => n !== 0);
    if (/opening\s*balance/i.test(description) && moved.every((n) => n === balance)) {
      opening_paise ??= balance;
      return;
    }
    if (!date) {
      warnings.push(`Line ${line}: we could not read the date "${cell(at.date)}", so this row is left out.`);
      return;
    }
    let debit: number | null;
    let credit: number | null;
    if (twoColumns(at)) {
      debit = toPaise(cell(at.debit));
      credit = toPaise(cell(at.credit));
    } else {
      const side = readSide(cell(at.side));
      const amount = toPaise(cell(at.amount));
      debit = side === 'debit' ? amount : side === 'credit' ? 0 : null;
      credit = side === 'credit' ? amount : side === 'debit' ? 0 : null;
    }
    if (debit === null || credit === null) {
      warnings.push(`Line ${line}: we could not read the amount, so this row is left out.`);
      return;
    }
    if (debit === 0 && credit === 0) return;
    // In the debit column, "1,499 Dr", "(1,499)" and "-1,499" all mean money out.
    // In the credit column, a minus takes back money that came in, so that is money out too.
    lines.push({ date, description, debit: Math.abs(debit) + Math.max(0, -credit), credit: Math.max(0, credit), balance });
  });

  // Some banks put the newest payment first.
  if (lines.length > 1 && lines[0].date > lines[lines.length - 1].date) lines = lines.reverse();

  const first = lines[0];
  if (opening_paise === null && first && first.balance !== null) {
    opening_paise = first.balance - first.credit + first.debit;
  }
  const closing_paise = lines.reduce<number | null>((last, l) => l.balance ?? last, opening_paise);

  const rows: StatementRow[] = [];
  for (const { date, description, debit, credit } of lines) {
    if (debit > 0) rows.push({ date, description, amount_paise: debit, direction: 'debit' });
    if (credit > 0) rows.push({ date, description, amount_paise: credit, direction: 'credit' });
  }
  if (rows.length === 0) throw new Error('We found no payments in this file.');
  if (rows.length > MAX_ROWS) {
    throw new Error(`This file has ${rows.length} rows. We can read ${MAX_ROWS}. Try fewer months.`);
  }

  const sum = (side: 'debit' | 'credit') =>
    rows.filter((r) => r.direction === side).reduce((total, r) => total + r.amount_paise, 0);
  const total_credits_paise = sum('credit');
  const total_debits_paise = sum('debit');
  const checked = opening_paise !== null && closing_paise !== null;
  const gap_paise = checked ? closing_paise! - (opening_paise! + total_credits_paise - total_debits_paise) : 0;

  return {
    payload: { opening_paise, closing_paise, rows },
    gap_paise,
    data_check: !checked ? 'not_checked' : gap_paise === 0 ? 'ok' : 'gap',
    total_credits_paise,
    total_debits_paise,
    warnings,
    suspicious_rows: rows.map((r) => r.description).filter(detectSuspiciousText),
  };
}

/** Reads a file that the visitor picked. It stays in the browser. The errors say what to do next. */
export async function readStatementFile(file: File): Promise<ParsedCsvSummary> {
  if (!/\.csv$/i.test(file.name)) {
    throw new Error('Please choose a CSV file. Photos and PDFs can’t be read yet. Most banks offer a CSV beside the PDF.');
  }
  if (file.size > 1_000_000) throw new Error('This file is bigger than 1 MB. Try fewer months.');
  return parseStatementCsv(await file.text());
}

export interface ParsedSmsResult {
  rows: StatementRow[];
  detected_balance_paise: number | null;
  suspicious_rows: string[];
  unmatched_lines: string[];
}

const AMOUNT = '(?:rs\\.?|inr|₹)\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)';
const OUT = 'debited|spent|paid|withdrawn|sent|deducted';
const IN = 'credited|received|deposited';
const DATE = '(\\d{1,2}[/\\-.]\\d{1,2}[/\\-.]\\d{2,4}|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[\\s\\-]?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\\s\\-,]*\\d{2,4})';

/**
 * Reads pasted bank messages, one on each line, such as:
 *   Rs.1,499.00 debited from A/c **4821 on 04-12-2026 via UPI/IronPulse Gym. Avl Bal: Rs.64,210.00.
 */
export function parseBankSms(text: string): ParsedSmsResult {
  const lines = text.split(/\r\n?|\n/).map((l) => l.trim()).filter(Boolean);
  const rows: StatementRow[] = [];
  const suspicious_rows: string[] = [];
  const unmatched_lines: string[] = [];
  const balances: Array<{ date: string; balance: number; moved: number }> = [];

  for (const line of lines) {
    // The balance has an amount too. Take it out first, so it is never read as the payment.
    const balance = line.match(new RegExp(`(?:avl|available|a/c|clr)?\\.?\\s*bal(?:ance)?\\.?(?:\\s+is)?[:\\s-]*(?:${AMOUNT})`, 'i'));
    const rest = balance ? line.replace(balance[0], ' ') : line;
    // These did not move any money. "Debited for the EMI due on 5 Dec" and "as per your request" did.
    const nothingHappened =
      /\b(?:will be|to be|failed|declined|otp|reversed|requested)\b|\b(?:payment|collect|money)\s+request\b|\brequest\s+(?:of|for|from)\b/i.test(rest);
    const near =
      rest.match(new RegExp(`${AMOUNT}\\s*(?:is|was|has been|have been)?\\s*(${OUT}|${IN})\\b`, 'i')) ??
      rest.match(new RegExp(`\\b(${OUT}|${IN})\\s*(?:by|with|for|of|from|to|a/c|\\s)*${AMOUNT}`, 'i'));
    const dated = rest.match(new RegExp(DATE, 'i'));
    const date = dated ? normalizeDate(dated[1]) : null;
    if (!near || !date || nothingHappened) {
      unmatched_lines.push(line);
      continue;
    }
    const [amount, verb] = /^\d/.test(near[1]) ? [near[1], near[2]] : [near[2], near[1]];
    const amount_paise = toPaise(amount);
    if (!amount_paise) {
      unmatched_lines.push(line);
      continue;
    }

    const isIn = new RegExp(`^(?:${IN})$`, 'i').test(verb);
    const shop =
      rest.match(/\b(?:via|by|towards)\s+(?!rs\b|inr\b|₹)([^.]*[\p{L}][^.]*)/iu) ??
      rest.match(/\b(?:to|at)\s+((?!a\/c)[^.]*[\p{L}][^.]*)/iu) ??
      rest.match(/(?:info|ref)[:\s]+([^.]+)/i);
    const description = shop?.[1].trim() || (isIn ? 'Bank SMS Credit' : 'Bank SMS Debit');

    const balance_paise = balance ? toPaise(balance[1]) : null;
    if (balance_paise !== null) balances.push({ date, balance: balance_paise, moved: isIn ? amount_paise : -amount_paise });
    if (detectSuspiciousText(line)) suspicious_rows.push(description);
    rows.push({ date, description, amount_paise, direction: isIn ? 'credit' : 'debit' });
  }

  return { rows, detected_balance_paise: newestBalance(balances), suspicious_rows, unmatched_lines };
}

/** The balance after the newest message. On one day, the sums show which message came last. */
function newestBalance(list: Array<{ date: string; balance: number; moved: number }>): number | null {
  if (list.length === 0) return null;
  let newestFirst = list[0].date > list[list.length - 1].date;
  if (list[0].date === list[list.length - 1].date) {
    const fits = (a: number, b: number) => list[b].balance === list[a].balance + list[b].moved;
    const pairs = list.slice(1).map((_, i) => i);
    newestFirst = pairs.filter((i) => fits(i + 1, i)).length > pairs.filter((i) => fits(i, i + 1)).length;
  }
  const inOrder = newestFirst ? [...list].reverse() : list;
  return inOrder.reduce((last, next) => (next.date >= last.date ? next : last)).balance;
}

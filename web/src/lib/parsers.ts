import type { PostRowsRequest, StatementRow } from './types';

/**
 * Deterministic CSV and Indian bank SMS parser.
 * Uses plain TypeScript string/regex logic only — zero AI.
 */

export interface ParsedCsvSummary {
  payload: PostRowsRequest;
  computed_closing_paise: number;
  gap_paise: number;
  data_check: 'ok' | 'gap';
  total_credits_paise: number;
  total_debits_paise: number;
  warnings: string[];
  suspicious_rows: string[];
}

function toPaise(raw: string): number {
  const cleaned = raw.replace(/[₹,\s]/g, '').replace(/^(Rs\.?|INR)/i, '');
  if (!cleaned || cleaned === '-') return 0;
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function normalizeDate(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const dmy = trimmed.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (dmy) {
    const d = dmy[1].padStart(2, '0');
    const m = dmy[2].padStart(2, '0');
    const y = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${y}-${m}-${d}`;
  }
  return null;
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

export function detectSuspiciousText(text: string): boolean {
  return SUSPICIOUS_PATTERNS.some((re) => re.test(text));
}

export function parseStatementCsv(csvText: string): ParsedCsvSummary {
  const rawLines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (rawLines.length === 0) {
    throw new Error('The CSV file is empty.');
  }

  const headerCols = splitCsvLine(rawLines[0]).map((c) => c.toLowerCase());
  const dateIdx = headerCols.findIndex((c) => c.includes('date'));
  const descIdx = headerCols.findIndex((c) => c.includes('desc') || c.includes('narr') || c.includes('merchant'));
  const debitIdx = headerCols.findIndex((c) => c.includes('debit') || c.includes('withdraw'));
  const creditIdx = headerCols.findIndex((c) => c.includes('credit') || c.includes('deposit'));
  const balIdx = headerCols.findIndex((c) => c.includes('balance') || c.includes('bal'));

  if (dateIdx === -1 || descIdx === -1 || debitIdx === -1 || creditIdx === -1) {
    throw new Error('Expected columns: date, description, debit, credit, balance');
  }

  const rows: StatementRow[] = [];
  const warnings: string[] = [];
  const suspicious_rows: string[] = [];

  let opening_paise = 0;
  let closing_paise = 0;
  let openingFound = false;
  let total_credits_paise = 0;
  let total_debits_paise = 0;

  for (let i = 1; i < rawLines.length; i++) {
    const cols = splitCsvLine(rawLines[i]);
    const rawDate = cols[dateIdx] ?? '';
    const date = normalizeDate(rawDate);
    if (!date) {
      warnings.push(`Row ${i + 1}: skipped unparseable date "${rawDate}"`);
      continue;
    }

    const description = (cols[descIdx] ?? '').trim() || 'Unknown merchant';
    const debitPaise = toPaise(cols[debitIdx] ?? '');
    const creditPaise = toPaise(cols[creditIdx] ?? '');
    const balancePaise = balIdx !== -1 ? toPaise(cols[balIdx] ?? '') : 0;

    if (!openingFound && /opening\s*balance/i.test(description)) {
      opening_paise = balancePaise;
      closing_paise = balancePaise;
      openingFound = true;
      continue;
    }

    if (!openingFound && balIdx !== -1 && i === 1) {
      opening_paise = balancePaise - creditPaise + debitPaise;
      openingFound = true;
    }

    if (balIdx !== -1 && cols[balIdx] !== undefined && cols[balIdx] !== '') {
      closing_paise = balancePaise;
    }

    if (detectSuspiciousText(description)) {
      suspicious_rows.push(description);
    }

    if (debitPaise > 0) {
      total_debits_paise += debitPaise;
      rows.push({ date, description, amount_paise: debitPaise, direction: 'debit' });
    }
    if (creditPaise > 0) {
      total_credits_paise += creditPaise;
      rows.push({ date, description, amount_paise: creditPaise, direction: 'credit' });
    }
  }

  const computed_closing_paise = opening_paise + total_credits_paise - total_debits_paise;
  if (balIdx === -1) {
    closing_paise = computed_closing_paise;
  }
  const gap_paise = closing_paise - computed_closing_paise;

  return {
    payload: { opening_paise, closing_paise, rows },
    computed_closing_paise,
    gap_paise,
    data_check: gap_paise === 0 ? 'ok' : 'gap',
    total_credits_paise,
    total_debits_paise,
    warnings,
    suspicious_rows,
  };
}

export interface ParsedSmsResult {
  rows: StatementRow[];
  detected_balance_paise: number | null;
  suspicious_rows: string[];
  unmatched_lines: string[];
}

/**
 * Parses pasted Indian bank alert SMS lines without AI.
 * Examples handled:
 *   Rs.1,499.00 debited from A/c **4821 on 04-12-2026 via UPI/IronPulse Gym. Avl Bal: Rs.64,210.00.
 *   INR 14,500 credited to A/c **4821 on 09-12-2026 by NEFT/Saffron Labs. Avl Bal: Rs.59,262.00.
 */
export function parseBankSms(text: string): ParsedSmsResult {
  const lines = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const rows: StatementRow[] = [];
  const suspicious_rows: string[] = [];
  const unmatched_lines: string[] = [];
  let detected_balance_paise: number | null = null;

  for (const line of lines) {
    const amountMatch = line.match(/(?:Rs\.?|INR|₹)\s*([0-9,]+(?:\.[0-9]{1,2})?)/i);
    const isDebit = /\b(debited|spent|paid|withdrawn|sent|deducted)\b/i.test(line);
    const isCredit = /\b(credited|received|deposited)\b/i.test(line);

    if (!amountMatch || (!isDebit && !isCredit)) {
      unmatched_lines.push(line);
      continue;
    }

    const amount_paise = toPaise(amountMatch[1]);
    const dateMatch = line.match(/\bon\s+(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{4}-\d{2}-\d{2})/i);
    const date = (dateMatch ? normalizeDate(dateMatch[1]) : null) ?? '2026-12-30';

    const merchantMatch =
      line.match(/\b(?:via|by|to|at|towards)\s+([A-Za-z0-9\s\/\-\.\(\)&<>:'"]+?)(?:\.\s*(?:Avl|Bal|Ref|UPI|Not)|$)/i) ??
      line.match(/(?:Info|Ref)[:\s]+([^\.]+)/i);
    const description = merchantMatch ? merchantMatch[1].trim() : isCredit ? 'Bank SMS Credit' : 'Bank SMS Debit';

    const balMatch = line.match(/(?:Avl\.?\s*Bal(?:ance)?|Bal(?:ance)?)[:\s]*(?:Rs\.?|INR|₹)?\s*([0-9,]+(?:\.[0-9]{1,2})?)/i);
    if (balMatch) {
      detected_balance_paise = toPaise(balMatch[1]);
    }

    if (detectSuspiciousText(line) || detectSuspiciousText(description)) {
      suspicious_rows.push(description);
    }

    rows.push({
      date,
      description,
      amount_paise,
      direction: isCredit && !isDebit ? 'credit' : 'debit',
    });
  }

  return { rows, detected_balance_paise, suspicious_rows, unmatched_lines };
}

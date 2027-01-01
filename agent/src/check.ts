/** A number, with or without a rupee sign in front of it. */
const NUMBER = /(₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d{1,2})?)/gi;

/** ०-९ become 0-9, so a Hindi answer is checked too. */
function plainDigits(text: string): string {
  return text.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966));
}

/** Dates and counts, such as "6 Jan" or "2027", are not money. */
function isMoney(sign: string | undefined, rupees: number): boolean {
  if (sign) return true;
  return rupees >= 1000 && rupees !== 2026 && rupees !== 2027;
}

/** Every amount of money in a text, in paise. */
export function amountsIn(text: string): number[] {
  const found: number[] = [];
  for (const [, sign, digits] of plainDigits(text).matchAll(NUMBER)) {
    const rupees = Number(digits!.replaceAll(",", ""));
    if (isMoney(sign, rupees)) {
      found.push(Math.round(rupees * 100));
    }
  }
  return found;
}

/** Every amount the guard gave us: all values whose name ends in "_paise". */
export function amountsFrom(data: unknown): number[] {
  if (typeof data !== "object" || data === null) {
    return [];
  }
  const found: number[] = [];
  for (const [name, value] of Object.entries(data)) {
    if (name.endsWith("_paise") && typeof value === "number") {
      found.push(Math.abs(value));
    } else {
      found.push(...amountsFrom(value));
    }
  }
  return found;
}

/** Amounts in the AI's answer that no tool gave it. */
export function madeUp(answer: string, seen: unknown[]): number[] {
  const real = amountsFrom(seen);
  return amountsIn(answer).filter((amount) => !real.includes(amount));
}

// Made once: building a formatter is slow, and the amounts on the page count on every frame.
const WHOLE = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const WITH_PAISE = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Pure formatting helpers.
 * All money enters in whole-number paise and is divided by 100 ONLY at display time.
 */
export function formatInr(paise: number, options?: { showPaise?: boolean; signed?: boolean }): string {
  const showPaise = options?.showPaise ?? false;
  const signed = options?.signed ?? false;
  const negative = paise < 0;
  const absPaise = Math.abs(Math.round(paise));
  const rupees = absPaise / 100;

  const formatted = (showPaise || absPaise % 100 !== 0 ? WITH_PAISE : WHOLE).format(rupees);

  if (negative) return `−₹${formatted}`;
  if (signed && paise > 0) return `+₹${formatted}`;
  return `₹${formatted}`;
}

export function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const [y, m, d] = parts;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d} ${months[(m - 1) % 12] ?? ''} ${y}`.replace(/\s2027$/, '');
}

/** "December 2026" for "2026-12". */
export function formatMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const names = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  return names[m - 1] ? `${names[m - 1]} ${y}` : month;
}

export function formatFullDate(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const [y, m, d] = parts;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d} ${months[(m - 1) % 12] ?? ''} ${y}`;
}

export function formatCountdown(expiresAtIso: string, nowMs: number): { label: string; expired: boolean } {
  const target = Date.parse(expiresAtIso);
  if (Number.isNaN(target)) return { label: '—', expired: false };
  const diff = Math.max(0, target - nowMs);
  if (diff === 0) return { label: 'Expired', expired: true };
  const mins = Math.floor(diff / 60000);
  const secs = Math.floor((diff % 60000) / 1000);
  return {
    label: `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
    expired: false,
  };
}

export function shortHash(hash: string): string {
  if (!hash) return '—';
  return hash.length > 14 ? `${hash.slice(0, 8)}…${hash.slice(-4)}` : hash;
}

import React from 'react';
import { formatInr } from '@/lib/format';
import type { BudgetCategory } from '@/lib/types';

/** Where the limit stands in every row, in percent of its width. */
const LINE = 72;

/**
 * What went out in each category. Without limits all bars share one scale of rupees.
 * With `limits`, every bar shows how much of its own limit is used, so all limits stand on one line.
 */
export function SpendingBars({ categories, limits = false }: { categories: BudgetCategory[]; limits?: boolean }) {
  const rows = categories
    .map((c) => ({ ...c, out: c.spent_paise + c.locked_paise }))
    .sort((a, b) => b.out - a.out);
  const most = Math.max(1, ...rows.map((c) => c.out));

  return (
    <ol className={limits ? 'bars limits' : 'bars'}>
      {rows.map((c, i) => {
        const over = c.out - c.limit_paise;
        const part = (paise: number) => (limits ? (paise / Math.max(1, c.limit_paise)) * LINE : (paise / most) * 100);
        const bills = Math.min(100, part(c.locked_paise));
        const all = Math.min(100, part(c.out));
        return (
          <li key={c.name} style={{ '--i': i } as React.CSSProperties} className={limits && over > 0 ? 'over' : undefined}>
            <span>
              {c.name}
              {limits && <small>{over > 0 ? `${formatInr(over)} over the example limit` : `${formatInr(-over)} under the example limit`}</small>}
            </span>
            <span className="track" aria-hidden="true">
              <i className="bills" style={{ width: `${bills}%` }} />
              <i className="rest" style={{ width: `${all - bills}%` }} />
              {limits && over > 0 && <i className="beyond" style={{ left: `${LINE}%`, width: `${all - LINE}%` }} />}
              {limits && part(c.out) > 100 && <i className="torn" />}
              {limits && <i className="mark" style={{ left: `${LINE}%` }} />}
            </span>
            <b>{formatInr(c.out)}</b>
          </li>
        );
      })}
    </ol>
  );
}

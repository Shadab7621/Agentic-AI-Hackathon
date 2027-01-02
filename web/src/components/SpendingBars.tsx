import React from 'react';
import { formatInr } from '@/lib/format';
import type { BudgetCategory } from '@/lib/types';

/** What went out in each category. With `limits`, also how it compares with the example limit. */
export function SpendingBars({ categories, limits = false }: { categories: BudgetCategory[]; limits?: boolean }) {
  const rows = categories
    .map((c) => ({ ...c, out: c.spent_paise + c.locked_paise }))
    .sort((a, b) => b.out - a.out);
  const most = Math.max(1, ...rows.map((c) => Math.max(c.out, limits ? c.limit_paise : 0)));
  const part = (paise: number) => `${(paise / most) * 100}%`;

  return (
    <ol className={limits ? 'bars limits' : 'bars'}>
      {rows.map((c, i) => {
        const over = c.out - c.limit_paise;
        return (
          <li key={c.name} style={{ '--i': i } as React.CSSProperties} className={limits && over > 0 ? 'over' : undefined}>
            <span>
              {c.name}
              {limits && <small>{over > 0 ? `${formatInr(over)} over the example limit` : `${formatInr(-over)} under the example limit`}</small>}
            </span>
            <span className="track" aria-hidden="true">
              <i className="bills" style={{ width: part(c.locked_paise) }} />
              <i className="rest" style={{ width: part(c.spent_paise) }} />
              {limits && <i className="mark" style={{ left: part(c.limit_paise) }} />}
            </span>
            <b>{formatInr(c.out)}</b>
          </li>
        );
      })}
    </ol>
  );
}

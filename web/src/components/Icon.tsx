const PATHS = {
  home: 'M3 4h3.5v9H3zM8.25 8h3.5v5h-3.5zM13.500 13H17v4h-3.5z',
  ask: 'M3 4h14v10H9l-3.5 3v-3H3zM6.500 9h7',
  spending: 'M3 4.5h14M3 10h9M3 15.5h5',
  tests: 'M10 2.5l6.5 2.25V9.5c0 4-2.8 6.600-6.500 8-3.700-1.400-6.500-4-6.500-8V4.750zM7.5 7.5l5 5M12.500 7.500l-5 5',
  rules: 'M5 9h10v7.5H5zM7 9V6.500a3 3 0 0 1 6 0V9',
  approvals: 'M4 10.500l4 4 8-9',
  clip: 'M15.500 9.500l-5.700 5.700a3.400 3.400 0 0 1-4.800-4.800l6.400-6.400a2.300 2.300 0 0 1 3.200 3.200l-6.300 6.300a1.100 1.100 0 0 1-1.600-1.600l5.300-5.300',
  down: 'M5 8l5 5 5-5',
} as const;

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className={`i i-${name}`} viewBox="0 0 20 20" aria-hidden="true">
      {/* One path for each part, so that the parts can move on their own. */}
      {PATHS[name].split(/(?=M)/).map((d) => (
        <path key={d} d={d} pathLength={1} />
      ))}
    </svg>
  );
}

/** Three days: fine, tight, and the one that falls through the floor. */
export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M1 3h6v13H1z" />
      <path d="M9 9h6v7H9z" />
      <path className="drop" d="M17 16h6v6h-6z" />
    </svg>
  );
}

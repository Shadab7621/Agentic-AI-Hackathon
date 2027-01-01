'use client';

// Shown when a page breaks, most often because part of it did not load on a
// weak connection. Loading the page again fixes that.
export default function PageProblem() {
  return (
    <section className="ledger-card p-5 sm:p-7" role="alert">
      <h1 className="font-serif-editorial text-[2rem] leading-tight">This page did not load.</h1>
      <p className="mt-2 text-[15px] text-[var(--color-muted)] max-w-xl">
        Your connection may have dropped for a moment. Nothing was changed or approved.
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="mt-4 px-4 py-2.5 rounded-[4px] text-[13px] font-medium bg-[var(--color-ink)] text-white hover:bg-[#1f2330] cursor-pointer"
      >
        Load it again
      </button>
    </section>
  );
}

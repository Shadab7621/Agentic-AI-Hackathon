'use client';

// Shown when a page breaks, most often because part of it did not load on a
// weak connection. Loading the page again fixes that.
export default function PageProblem() {
  return (
    <section className="card blank alone" role="alert">
      <h1>This page did not load</h1>
      <p>Your connection may have dropped for a moment. Nothing was changed or approved.</p>
      <button type="button" className="btn blue" onClick={() => window.location.reload()}>
        Load it again
      </button>
    </section>
  );
}

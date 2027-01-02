import Link from 'next/link';

export const metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <section className="card blank alone">
      <h1>There is no page here</h1>
      <p>The address may be old or mistyped.</p>
      <Link className="btn blue" href="/week">
        Open the dashboard
      </Link>
    </section>
  );
}

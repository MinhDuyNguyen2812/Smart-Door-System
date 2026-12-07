import Link from "next/link";

export default function NotFound() {
  return (
    <main data-state="OFFLINE" className="grid min-h-dvh place-items-center px-6 text-center">
      <div>
        <p className="font-mono text-sm uppercase tracking-[0.2em] text-muted">404</p>
        <h1 className="mt-3 font-display text-5xl font-semibold tracking-tight">This door doesn&apos;t exist.</h1>
        <Link href="/dashboard" className="mt-8 inline-flex h-12 items-center rounded-xl bg-fg px-6 text-sm font-medium text-bg">
          Back to the dashboard
        </Link>
      </div>
    </main>
  );
}

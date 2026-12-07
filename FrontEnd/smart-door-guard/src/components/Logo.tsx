export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden>
      <rect x="1.5" y="1.5" width="29" height="29" rx="9" stroke="currentColor" strokeWidth="1.5" opacity=".35" />
      <path d="M9 24V9.5A2.5 2.5 0 0 1 11.5 7h9A2.5 2.5 0 0 1 23 9.5V24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M7 24h18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="19" cy="16" r="1.7" fill="var(--st, var(--safe))" />
    </svg>
  );
}

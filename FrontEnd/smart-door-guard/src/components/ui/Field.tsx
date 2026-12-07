import clsx from "clsx";
import type { InputHTMLAttributes, ReactNode } from "react";

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: ReactNode;
  error?: string | null;
}

export function Field({ label, hint, error, id, className, ...rest }: Props) {
  const fid = id ?? `f-${label.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <div className="space-y-1.5">
      <label htmlFor={fid} className="text-sm font-medium text-fg">
        {label}
      </label>
      <input
        id={fid}
        aria-invalid={!!error}
        aria-describedby={error ? `${fid}-err` : hint ? `${fid}-hint` : undefined}
        {...rest}
        className={clsx(
          "h-12 w-full rounded-xl border bg-bg/60 px-4 text-base text-fg placeholder:text-muted/70 transition focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15",
          error ? "border-alarm" : "border-line",
          className,
        )}
      />
      {error ? (
        <p id={`${fid}-err`} className="text-sm text-alarm">{error}</p>
      ) : hint ? (
        <p id={`${fid}-hint`} className="text-sm text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

import clsx from "clsx";
import type { RealtimeStatus } from "@/lib/api/types";

export function StatusPill({ online, realtime }: { online: boolean; realtime: RealtimeStatus }) {
  const label = !online ? "Offline" : realtime === "live" ? "Live" : "Online";
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-muted">
      <span className={clsx("size-2 rounded-full", online ? "bg-safe" : "bg-muted/60", online && realtime === "live" && "animate-blink")} />
      {label}
      {online && realtime !== "live" && <span className="text-[0.68rem] opacity-70">· refreshing</span>}
    </span>
  );
}

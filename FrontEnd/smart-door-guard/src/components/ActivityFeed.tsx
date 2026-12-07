"use client";
import clsx from "clsx";
import { DoorClosed, DoorOpen, Info, Lock, LockOpen, RotateCw, Send, ShieldAlert, Wifi, WifiOff, type LucideIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { clock, dayLabel, relativeTime } from "@/lib/time";
import type { EventKind, GuardEvent } from "@/lib/types";
import { Button } from "./ui/Button";
import { Skeleton } from "./ui/Skeleton";

function visual(e: GuardEvent): { Icon: LucideIcon; tone: string } {
  switch (e.kind as EventKind) {
    case "alarm":
      return { Icon: ShieldAlert, tone: "bg-alarm-soft text-alarm" };
    case "state":
      return e.state === "ARMED" ? { Icon: Lock, tone: "bg-armed-soft text-armed" } : { Icon: LockOpen, tone: "bg-safe-soft text-safe" };
    case "door":
      return /opened/i.test(e.message) ? { Icon: DoorOpen, tone: "bg-armed-soft text-armed" } : { Icon: DoorClosed, tone: "bg-surface-2 text-muted" };
    case "command":
      return { Icon: Send, tone: "bg-surface-2 text-accent" };
    case "online":
      return { Icon: Wifi, tone: "bg-safe-soft text-safe" };
    case "offline":
      return { Icon: WifiOff, tone: "bg-alarm-soft text-alarm" };
    case "boot":
      return { Icon: RotateCw, tone: "bg-surface-2 text-muted" };
    default:
      return { Icon: Info, tone: "bg-surface-2 text-muted" };
  }
}

const FILTERS = [
  { id: "all", label: "All", match: () => true },
  { id: "alerts", label: "Alarms", match: (e: GuardEvent) => e.kind === "alarm" },
  { id: "door", label: "Door", match: (e: GuardEvent) => e.kind === "door" },
  { id: "system", label: "System", match: (e: GuardEvent) => ["online", "offline", "boot", "command", "state", "info"].includes(e.kind) },
] as const;

export function ActivityRow({ e, now }: { e: GuardEvent; now: number }) {
  const { Icon, tone } = visual(e);
  return (
    <li className="flex items-center gap-3.5 py-3">
      <span className={clsx("grid size-10 shrink-0 place-items-center rounded-xl", tone)}>
        <Icon className="size-[18px]" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[0.95rem] font-medium text-fg">{e.message}</p>
        <p className="text-xs text-muted">{relativeTime(e.created_at, now)}</p>
      </div>
      <time dateTime={e.created_at} className="font-mono text-xs tabular-nums text-muted">
        {clock(e.created_at)}
      </time>
    </li>
  );
}

export function ActivityFeedSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading activity">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3.5">
          <Skeleton className="size-10" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-3/4" />
            <Skeleton className="h-3 w-1/4" />
          </div>
          <Skeleton className="h-3 w-10" />
        </div>
      ))}
    </div>
  );
}

interface Props {
  events: GuardEvent[];
  now: number;
  hasMore?: boolean;
  onLoadMore?: () => Promise<void>;
  filterable?: boolean;
}

export function ActivityFeed({ events, now, hasMore, onLoadMore, filterable }: Props) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [busy, setBusy] = useState(false);

  const groups = useMemo(() => {
    const match = FILTERS.find((f) => f.id === filter)!.match;
    const map = new Map<string, GuardEvent[]>();
    for (const e of events.filter(match)) {
      const k = dayLabel(e.created_at, now);
      map.set(k, [...(map.get(k) ?? []), e]);
    }
    return [...map.entries()];
  }, [events, filter, now]);

  return (
    <div>
      {filterable && (
        <div className="-mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Filter activity">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              role="tab"
              aria-selected={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={clsx("h-9 shrink-0 rounded-full border px-4 text-sm font-medium transition", filter === f.id ? "border-fg bg-fg text-bg" : "border-line bg-surface text-muted hover:text-fg")}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      {groups.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted">Nothing here for this filter yet.</p>
      ) : (
        groups.map(([day, list]) => (
          <section key={day} className="mb-2">
            <h3 className="sticky top-16 z-[1] -mx-1 bg-bg/90 px-1 py-2 font-mono text-[0.68rem] uppercase tracking-[0.16em] text-muted backdrop-blur">{day}</h3>
            <ul className="divide-y divide-line/70">
              {list.map((e) => (
                <ActivityRow key={e.id} e={e} now={now} />
              ))}
            </ul>
          </section>
        ))
      )}

      {hasMore && onLoadMore && (
        <div className="mt-4 flex justify-center">
          <Button
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onLoadMore();
              } finally {
                setBusy(false);
              }
            }}
          >
            Load older activity
          </Button>
        </div>
      )}
    </div>
  );
}

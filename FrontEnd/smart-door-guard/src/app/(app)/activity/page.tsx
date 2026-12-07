"use client";
import { History } from "lucide-react";
import { ActivityFeed, ActivityFeedSkeleton } from "@/components/ActivityFeed";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { useGuard } from "@/hooks/useGuard";

export default function ActivityPage() {
  const g = useGuard();

  return (
    <div className="mx-auto max-w-2xl">
      <header className="mb-6">
        <p className="font-mono text-[0.7rem] uppercase tracking-[0.18em] text-muted">{g.device?.name ?? "Activity"}</p>
        <h1 className="font-display text-4xl font-semibold tracking-[-0.02em]">Activity</h1>
      </header>

      {g.loadState === "loading" || g.eventsLoad === "loading" ? (
        <ActivityFeedSkeleton rows={8} />
      ) : g.loadState === "error" || g.eventsLoad === "error" ? (
        <ErrorState title="Couldn't load activity" message={g.error} onRetry={g.retry} />
      ) : g.events.length === 0 ? (
        <EmptyState icon={History} title="No activity yet">
          Arming, disarming, door and alarm events will appear here as they happen.
        </EmptyState>
      ) : (
        <ActivityFeed events={g.events} now={g.now} hasMore={g.hasMoreEvents} onLoadMore={g.loadMoreEvents} filterable />
      )}
    </div>
  );
}

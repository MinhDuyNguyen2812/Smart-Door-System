import { ActivityFeedSkeleton } from "./ActivityFeed";
import { Skeleton } from "./ui/Skeleton";

export function DashboardSkeleton() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]" aria-busy="true" aria-label="Loading dashboard">
      <div className="space-y-6 rounded-[2rem] border border-line bg-surface p-6">
        <Skeleton className="mx-auto h-4 w-40" />
        <Skeleton className="mx-auto aspect-square w-full max-w-[21rem] !rounded-full" />
        <Skeleton className="mx-auto h-14 w-full max-w-sm" />
      </div>
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-36 !rounded-3xl" />
          ))}
        </div>
        <div className="rounded-3xl border border-line bg-surface p-5">
          <ActivityFeedSkeleton rows={4} />
        </div>
      </div>
    </div>
  );
}

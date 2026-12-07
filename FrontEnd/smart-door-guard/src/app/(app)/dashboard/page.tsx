"use client";
import { DoorOpen, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ActivityFeed, ActivityFeedSkeleton } from "@/components/ActivityFeed";
import { DashboardSkeleton } from "@/components/DashboardSkeleton";
import { ArmControl } from "@/components/ArmControl";
import { GuardDial } from "@/components/GuardDial";
import { PairDeviceModal } from "@/components/PairDeviceModal";
import { DoorTile, LightTile, MotionTile, SignalTile } from "@/components/SensorTiles";
import { StatusPill } from "@/components/StatusPill";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { useGuard } from "@/hooks/useGuard";
import { clock, relativeTime } from "@/lib/time";

export default function DashboardPage() {
  const g = useGuard();
  const [pairing, setPairing] = useState(false);

  if (g.loadState === "loading") return <DashboardSkeleton />;
  if (g.loadState === "error") return <ErrorState title="We couldn't reach your guard" message={g.error} onRetry={g.retry} />;

  if (!g.device) {
    return (
      <>
        <EmptyState icon={DoorOpen} title="No guard paired yet" action={<Button variant="primary" size="lg" onClick={() => setPairing(true)}>Pair your first guard</Button>}>
          Create a device here, then paste the key into your ESP32 firmware. It will show up on this screen within a minute.
        </EmptyState>
        <PairDeviceModal open={pairing} onClose={() => setPairing(false)} />
      </>
    );
  }

  const d = g.device;
  const alarm = g.online && d.state === "ALARM";
  const caption = d.state === "ARMED" ? "Scanning" : d.state === "ALARM" ? "Intrusion" : "Ready";

  return (
    <div className="space-y-6">
      {alarm && (
        <div role="alert" className="flex animate-rise items-center gap-4 rounded-2xl border border-alarm/40 bg-alarm-soft p-4 text-alarm">
          <ShieldAlert className="size-6 shrink-0 animate-alarm" aria-hidden />
          <div className="min-w-0">
            <p className="font-display text-lg font-semibold leading-tight">Alarm active</p>
            <p className="text-sm text-fg/80">{g.events.find((e) => e.kind === "alarm")?.message ?? "A sensor triggered the siren."}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        {/* Hero */}
        <section className="relative overflow-hidden rounded-[2rem] border border-line bg-surface px-5 pb-8 pt-6 sm:px-8">
          <div className="grid-paper pointer-events-none absolute inset-0" aria-hidden />
          <div className="relative">
            <div className="mb-6 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h1 className="truncate font-display text-2xl font-semibold tracking-tight">{d.name}</h1>
                <p className="text-sm text-muted">{g.online ? `Checked in ${relativeTime(d.last_seen, g.now)}` : d.last_seen ? `Last seen ${clock(d.last_seen)}` : "Waiting for first check-in"}</p>
              </div>
              <StatusPill online={g.online} realtime={g.realtime} />
            </div>
            <GuardDial state={d.state} online={g.online} caption={caption} />
            <div className="mt-8">
              <ArmControl />
            </div>
          </div>
        </section>

        {/* Sensors + activity */}
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            <DoorTile door={d.door} armed={d.state !== "DISARMED"} />
            <MotionTile motion={d.motion} />
            <LightTile light={d.light} dark={d.dark} />
            <SignalTile device={d} now={g.now} />
          </div>

          <section className="rounded-3xl border border-line bg-surface p-5">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold tracking-tight">Recent activity</h2>
              <Link href="/activity" className="text-sm font-medium text-muted underline decoration-line underline-offset-4 transition hover:text-fg">
                See all
              </Link>
            </div>
            {g.eventsLoad === "loading" ? (
              <ActivityFeedSkeleton rows={4} />
            ) : g.eventsLoad === "error" ? (
              <p className="py-6 text-center text-sm text-muted">Couldn&apos;t load activity right now.</p>
            ) : g.events.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted">No events yet. Arm the guard or open the door to see the first entry.</p>
            ) : (
              <ActivityFeed events={g.events.slice(0, 5)} now={g.now} />
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

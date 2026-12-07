import clsx from "clsx";
import { Moon, Radar, Sun, Wifi } from "lucide-react";
import type { ReactNode } from "react";
import { signalQuality } from "@/lib/device-logic";
import { formatUptime, relativeTime } from "@/lib/time";
import type { Device } from "@/lib/types";

function Tile({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <section className={clsx("relative overflow-hidden rounded-3xl border border-line bg-surface p-4 sm:p-5", className)}>
      <h3 className="font-mono text-[0.68rem] uppercase tracking-[0.16em] text-muted">{label}</h3>
      {children}
    </section>
  );
}

export function DoorTile({ door, armed }: { door: Device["door"]; armed: boolean }) {
  const open = door === "opened";
  const warn = open && armed;
  return (
    <Tile label="Door">
      <div className="mt-4 flex items-end justify-between">
        {/* a tiny door that really swings */}
        <div className="relative h-16 w-11 [perspective:220px]" aria-hidden>
          <div className="absolute inset-0 rounded-t-md border-2 border-line bg-bg" />
          <div
            className={clsx("absolute inset-[3px] origin-left rounded-t-sm transition-transform duration-700 ease-[cubic-bezier(.3,1.3,.5,1)]", warn ? "bg-alarm" : open ? "bg-armed" : "bg-fg/80")}
            style={{ transform: open ? "rotateY(-68deg)" : "rotateY(0deg)" }}
          >
            <span className="absolute right-1.5 top-1/2 size-1.5 rounded-full bg-bg" />
          </div>
        </div>
        <div className="text-right">
          <p className={clsx("font-display text-2xl font-semibold leading-none", warn && "text-alarm")}>{open ? "Open" : "Closed"}</p>
          <p className="mt-1.5 text-xs text-muted">Reed switch</p>
        </div>
      </div>
    </Tile>
  );
}

export function MotionTile({ motion }: { motion: boolean }) {
  return (
    <Tile label="Motion">
      <div className="mt-4 flex items-end justify-between">
        <div className="relative grid size-16 place-items-center" aria-hidden>
          {motion && (
            <>
              <span className="absolute inset-0 animate-ring rounded-full border-2 border-armed" />
              <span className="absolute inset-0 animate-ring rounded-full border border-armed [animation-delay:1.1s]" />
            </>
          )}
          <span className={clsx("grid size-10 place-items-center rounded-full transition-colors", motion ? "bg-armed-soft text-armed" : "bg-surface-2 text-muted")}>
            <Radar className="size-5" />
          </span>
        </div>
        <div className="text-right">
          <p className={clsx("font-display text-2xl font-semibold leading-none", motion && "text-armed")}>{motion ? "Detected" : "Quiet"}</p>
          <p className="mt-1.5 text-xs text-muted">PIR sensor</p>
        </div>
      </div>
    </Tile>
  );
}

export function LightTile({ light, dark }: { light: number; dark: boolean }) {
  const pct = Math.min(1, Math.max(0, light / 4095));
  const len = 94.2; // half circumference for r=30
  return (
    <Tile label="Light">
      <div className="mt-4 flex items-end justify-between">
        <svg viewBox="0 0 72 40" className="h-14 w-24" aria-hidden>
          <path d="M6 36a30 30 0 0 1 60 0" fill="none" stroke="var(--surface-2)" strokeWidth="7" strokeLinecap="round" />
          <path d="M6 36a30 30 0 0 1 60 0" fill="none" stroke="var(--accent)" strokeWidth="7" strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - pct)} className="transition-[stroke-dashoffset] duration-1000 ease-out" />
        </svg>
        <div className="text-right">
          <p className="flex items-center justify-end gap-1.5 font-display text-2xl font-semibold leading-none">
            {dark ? <Moon className="size-5 text-muted" aria-hidden /> : <Sun className="size-5 text-armed" aria-hidden />}
            {dark ? "Dark" : "Bright"}
          </p>
          <p className="mt-1.5 font-mono text-xs text-muted tabular-nums">{light} / 4095</p>
        </div>
      </div>
    </Tile>
  );
}

export function SignalTile({ device, now }: { device: Device; now: number }) {
  const q = signalQuality(device.rssi);
  return (
    <Tile label="Connection">
      <div className="mt-4 flex items-end justify-between">
        <div className="flex h-12 items-end gap-1" aria-hidden>
          {[1, 2, 3, 4].map((b) => (
            <span key={b} className={clsx("w-2 rounded-sm transition-colors", b <= q.bars ? "bg-accent" : "bg-surface-2")} style={{ height: `${b * 25}%` }} />
          ))}
        </div>
        <div className="text-right">
          <p className="flex items-center justify-end gap-1.5 font-display text-2xl font-semibold leading-none">
            <Wifi className="size-5 text-muted" aria-hidden />
            {q.label}
          </p>
          <p className="mt-1.5 font-mono text-xs text-muted tabular-nums">
            {device.rssi !== null ? `${device.rssi} dBm · ` : ""}up {formatUptime(device.uptime_s)}
          </p>
        </div>
      </div>
      <p className="mt-3 border-t border-line pt-2.5 text-xs text-muted">Last check-in {relativeTime(device.last_seen, now)}</p>
    </Tile>
  );
}

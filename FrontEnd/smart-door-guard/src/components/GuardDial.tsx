import clsx from "clsx";
import { Lock, LockOpen, ShieldAlert, WifiOff } from "lucide-react";
import { stateText } from "@/lib/device-logic";
import type { GuardState } from "@/lib/types";

const TICKS = Array.from({ length: 72 }, (_, i) => {
  const a = ((i * 5 - 90) * Math.PI) / 180;
  const major = i % 6 === 0;
  const r1 = major ? 131 : 137;
  const r2 = 147;
  const f = (n: number) => Number(n.toFixed(2));
  return { major, x1: f(160 + r1 * Math.cos(a)), y1: f(160 + r1 * Math.sin(a)), x2: f(160 + r2 * Math.cos(a)), y2: f(160 + r2 * Math.sin(a)) };
});

interface Props {
  state: GuardState;
  online: boolean;
  caption: string;
}

/** The hero element: a watch-bezel style dial that scans while armed, pulses during an alarm and dims when offline. */
export function GuardDial({ state, online, caption }: Props) {
  const Icon = state === "ALARM" ? ShieldAlert : state === "ARMED" ? Lock : LockOpen;
  const scanning = online && state === "ARMED";
  const alarming = online && state === "ALARM";

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[21rem] select-none" role="img" aria-label={`${stateText(state)}${online ? "" : ", device offline"}`}>
      {/* soft glow */}
      <div className={clsx("absolute inset-[8%] rounded-full blur-3xl transition-opacity duration-700", online ? "opacity-40" : "opacity-0")} style={{ background: "var(--st-soft)" }} />

      {/* alarm ripples */}
      {alarming && (
        <>
          <span className="absolute inset-[6%] animate-ring rounded-full border-2 border-st" />
          <span className="absolute inset-[6%] animate-ring rounded-full border border-st [animation-delay:1.2s]" />
        </>
      )}

      {/* scanning sweep: a conic wedge masked to the band between disc and ticks */}
      <div
        aria-hidden
        className={clsx("absolute inset-[3%] rounded-full transition-opacity duration-700", scanning ? "animate-sweep opacity-100" : "opacity-0")}
        style={{
          background: "conic-gradient(from 0deg, transparent 0 280deg, color-mix(in oklab, var(--st) 45%, transparent) 360deg)",
          maskImage: "radial-gradient(circle, transparent 0 66%, #000 67% 91%, transparent 92%)",
          WebkitMaskImage: "radial-gradient(circle, transparent 0 66%, #000 67% 91%, transparent 92%)",
        }}
      />

      <svg viewBox="0 0 320 320" className="absolute inset-0 size-full">
        <g className={clsx("text-st transition-colors duration-700", alarming && "animate-alarm", !online && "opacity-30")}>
          {TICKS.map((t, i) => (
            <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} stroke="currentColor" strokeWidth={t.major ? 2.4 : 1.2} strokeLinecap="round" opacity={t.major ? 1 : 0.55} />
          ))}
        </g>
        <circle cx="160" cy="160" r="104" fill="var(--surface)" stroke="var(--line)" strokeWidth="1.5" />
        <circle cx="160" cy="160" r="96" fill="none" stroke="var(--line)" strokeWidth="1" strokeDasharray="2 5" />
      </svg>

      {/* centre */}
      <div className="absolute inset-[18%] grid place-items-center">
        <div className="flex flex-col items-center text-center">
          <div className={clsx("mb-2 grid size-12 place-items-center rounded-2xl bg-st-soft text-st transition-colors duration-500", alarming && "animate-alarm")}>
            {online ? <Icon className="size-6" aria-hidden /> : <WifiOff className="size-6" aria-hidden />}
          </div>
          <p key={state} className="animate-rise font-display text-[2rem] font-semibold leading-none tracking-tight text-fg sm:text-[2.2rem]">
            {stateText(state)}
          </p>
          <p className="mt-2 max-w-[10rem] font-mono text-[0.68rem] uppercase tracking-[0.14em] text-muted">{online ? caption : "Offline"}</p>
        </div>
      </div>
    </div>
  );
}

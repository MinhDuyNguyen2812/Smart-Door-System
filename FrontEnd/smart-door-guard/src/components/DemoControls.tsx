"use client";
import { FlaskConical } from "lucide-react";
import { useGuard } from "@/hooks/useGuard";
import { DEMO_MODE } from "@/lib/env";

/** Only rendered in demo mode: lets you poke the simulated device. */
export function DemoControls() {
  const { api } = useGuard();
  if (!DEMO_MODE || !api.simulate) return null;
  const sim = api.simulate.bind(api);
  const btn = "h-8 rounded-lg border border-line bg-surface px-2.5 text-xs font-medium hover:bg-surface-2";
  return (
    <div className="fixed right-3 top-[4.5rem] z-40 hidden items-center gap-1.5 rounded-xl border border-line bg-surface/95 p-1.5 shadow-lg backdrop-blur md:flex" aria-label="Demo controls">
      <FlaskConical className="ml-1 size-4 text-muted" aria-hidden />
      <button className={btn} onClick={() => sim("door")}>Toggle door</button>
      <button className={btn} onClick={() => sim("motion")}>Motion</button>
      <button className={btn} onClick={() => sim("alarm")}>Alarm</button>
      <button className={btn} onClick={() => sim("offline")}>Go offline</button>
    </div>
  );
}

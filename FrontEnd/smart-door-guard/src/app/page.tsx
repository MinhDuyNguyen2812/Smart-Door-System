import { BellRing, History, Radar } from "lucide-react";
import Link from "next/link";
import { GuardDial } from "@/components/GuardDial";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

const FEATURES = [
  { Icon: Radar, title: "Live, not polled", text: "Door, motion and light update the instant your guard reports. No refresh button." },
  { Icon: BellRing, title: "Alerts that say why", text: "Every push names the sensor that fired, so you know whether to worry." },
  { Icon: History, title: "A full memory", text: "Arm, disarm, door and alarm events, searchable by day and filtered by type." },
];

export default function Landing() {
  return (
    <div data-state="ARMED" className="relative isolate min-h-dvh overflow-hidden">
      <div className="grid-paper pointer-events-none absolute inset-0 -z-10" />
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <span className="flex items-center gap-2.5">
          <Logo />
          <span className="font-display text-lg font-semibold tracking-tight">Door Guard</span>
        </span>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link href="/login" className="inline-flex h-10 items-center rounded-xl border border-line bg-surface px-4 text-sm font-medium transition hover:bg-surface-2">
            Sign in
          </Link>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-20 pt-8 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16 lg:pt-20">
        <div className="animate-rise">
          <p className="mb-5 inline-flex items-center gap-2 font-mono text-[0.72rem] uppercase tracking-[0.18em] text-muted">
            <span className="size-1.5 rounded-full bg-st" /> ESP32 · Reed switch · PIR · Light
          </p>
          <h1 className="font-display text-[2.9rem] font-semibold leading-[0.98] tracking-[-0.03em] sm:text-6xl lg:text-7xl">
            Your door,
            <br />
            <span className="text-st">on watch.</span>
          </h1>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-muted">
            Arm it from the sofa, see who opened what and when, and get a push the moment something moves. The siren still sounds locally, even if your Wi-Fi doesn&apos;t.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Link href="/dashboard" className="inline-flex h-14 items-center rounded-xl bg-fg px-7 text-base font-medium text-bg transition hover:bg-fg/90 active:scale-[0.98]">
              Open dashboard
            </Link>
            <Link href="/login" className="inline-flex h-14 items-center rounded-xl border border-line bg-surface px-7 text-base font-medium transition hover:bg-surface-2">
              Create account
            </Link>
          </div>
        </div>

        <div className="animate-rise [animation-delay:120ms]">
          <GuardDial state="ARMED" online caption="Scanning" />
        </div>
      </main>

      <section className="mx-auto grid max-w-6xl gap-4 px-4 pb-24 sm:px-6 md:grid-cols-3">
        {FEATURES.map(({ Icon, title, text }) => (
          <div key={title} className="rounded-3xl border border-line bg-surface p-6">
            <Icon className="mb-5 size-6 text-st" aria-hidden />
            <h2 className="font-display text-xl font-semibold tracking-tight">{title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">{text}</p>
          </div>
        ))}
      </section>
    </div>
  );
}

"use client";
import clsx from "clsx";
import { History, LayoutDashboard, LogOut, Settings, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useGuard } from "@/hooks/useGuard";
import { useToast } from "@/hooks/useToast";
import { Logo } from "./Logo";
import { ThemeToggle } from "./ui/ThemeToggle";

const NAV: { href: string; label: string; Icon: LucideIcon }[] = [
  { href: "/dashboard", label: "Dashboard", Icon: LayoutDashboard },
  { href: "/activity", label: "Activity", Icon: History },
  { href: "/settings", label: "Settings", Icon: Settings },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { device, devices, online, selectDevice, api } = useGuard();
  const { toast } = useToast();
  const path = usePathname();
  const accent = !device || !online ? "OFFLINE" : device.state;

  async function signOut() {
    try {
      await api.signOut();
      window.location.assign("/login");
    } catch {
      toast({ tone: "error", title: "Could not sign out", detail: "Check your connection and try again." });
    }
  }

  return (
    <div data-state={accent} className="min-h-dvh transition-colors duration-700">
      {/* Top bar */}
      <header className="sticky top-0 z-30 border-b border-line/70 bg-bg/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Link href="/dashboard" className="flex items-center gap-2.5 text-fg" aria-label="Smart Door Guard home">
            <Logo />
            <span className="hidden font-display text-lg font-semibold tracking-tight sm:block">Door Guard</span>
          </Link>

          {devices.length > 1 && (
            <select
              aria-label="Select device"
              value={device?.id}
              onChange={(e) => selectDevice(e.target.value)}
              className="ml-2 h-10 max-w-[10rem] rounded-xl border border-line bg-surface px-3 text-sm font-medium"
            >
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}

          <nav className="ml-6 hidden items-center gap-1 md:flex" aria-label="Primary">
            {NAV.map(({ href, label, Icon }) => {
              const active = path.startsWith(href);
              return (
                <Link key={href} href={href} aria-current={active ? "page" : undefined} className={clsx("flex h-10 items-center gap-2 rounded-xl px-3.5 text-sm font-medium transition", active ? "bg-surface-2 text-fg" : "text-muted hover:text-fg")}>
                  <Icon className="size-4" aria-hidden />
                  {label}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <button onClick={signOut} aria-label="Sign out" className="grid size-10 place-items-center rounded-xl border border-line bg-surface text-muted transition hover:text-fg active:scale-95">
              <LogOut className="size-[18px]" aria-hidden />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-32 pt-6 sm:px-6 md:pb-16 md:pt-10">{children}</main>

      {/* Mobile tab bar */}
      <nav className="fixed inset-x-3 bottom-3 z-30 flex items-center justify-around rounded-2xl border border-line bg-surface/90 p-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] shadow-[0_16px_40px_-16px_rgb(0_0_0/0.5)] backdrop-blur-xl md:hidden" aria-label="Primary">
        {NAV.map(({ href, label, Icon }) => {
          const active = path.startsWith(href);
          return (
            <Link key={href} href={href} aria-current={active ? "page" : undefined} className={clsx("flex h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-[0.7rem] font-medium transition", active ? "bg-st-soft text-st" : "text-muted")}>
              <Icon className="size-5" aria-hidden />
              {label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

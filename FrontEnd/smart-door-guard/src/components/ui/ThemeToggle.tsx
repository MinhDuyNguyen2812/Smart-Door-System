"use client";
import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

export function ThemeToggle() {
  const [dark, setDark] = useState<boolean | null>(null);

  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);

  function toggle() {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    setDark(next);
    try {
      localStorage.setItem("sdg:theme", next ? "dark" : "light");
    } catch {
      /* ignore */
    }
  }

  return (
    <button
      onClick={toggle}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      className="grid size-10 place-items-center rounded-xl border border-line bg-surface text-muted transition hover:text-fg active:scale-95"
    >
      <Sun className="size-[18px] scale-0 rotate-90 transition-transform dark:scale-100 dark:rotate-0 absolute" aria-hidden />
      <Moon className="size-[18px] scale-100 transition-transform dark:scale-0 dark:-rotate-90 absolute" aria-hidden />
    </button>
  );
}

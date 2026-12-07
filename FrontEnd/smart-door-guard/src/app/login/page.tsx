"use client";
import { CircleAlert, MailCheck } from "lucide-react";
import Link from "next/link";
import { GuardDial } from "@/components/GuardDial";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { useAuthForm } from "@/hooks/useAuthForm";

export default function LoginPage() {
  const f = useAuthForm();
  const signup = f.mode === "signup";

  return (
    <div data-state="DISARMED" className="grid min-h-dvh lg:grid-cols-2">
      {/* Brand side */}
      <aside className="relative hidden overflow-hidden border-r border-line bg-surface lg:grid lg:place-items-center">
        <div className="grid-paper absolute inset-0" />
        <div className="relative w-full max-w-md px-10">
          <GuardDial state="DISARMED" online caption="Ready" />
          <p className="mt-10 font-display text-3xl font-semibold leading-tight tracking-tight">Know your door is handled, wherever you are.</p>
        </div>
      </aside>

      {/* Form side */}
      <main className="flex flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5" aria-label="Back to home">
            <Logo />
            <span className="font-display text-lg font-semibold tracking-tight">Door Guard</span>
          </Link>
          <ThemeToggle />
        </div>

        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          <h1 className="font-display text-4xl font-semibold tracking-[-0.02em]">{signup ? "Create your account" : "Welcome back"}</h1>
          <p className="mt-2 text-muted">{signup ? "Pair your guard in under a minute." : "Sign in to check on your door."}</p>

          {f.notice && (
            <div role="status" className="mt-6 flex gap-3 rounded-xl bg-safe-soft p-3.5 text-sm">
              <MailCheck className="mt-0.5 size-4 shrink-0 text-safe" aria-hidden />
              {f.notice}
            </div>
          )}
          {f.error && (
            <div role="alert" className="mt-6 flex gap-3 rounded-xl bg-alarm-soft p-3.5 text-sm">
              <CircleAlert className="mt-0.5 size-4 shrink-0 text-alarm" aria-hidden />
              {f.error}
            </div>
          )}

          <form onSubmit={f.submit} className="mt-7 space-y-4" noValidate={f.demo}>
            <Field label="Email" type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" value={f.email} onChange={(e) => f.setEmail(e.target.value)} required={!f.demo} />
            <Field label="Password" type="password" autoComplete={signup ? "new-password" : "current-password"} placeholder={signup ? "At least 8 characters" : "Your password"} value={f.password} onChange={(e) => f.setPassword(e.target.value)} required={!f.demo} minLength={signup ? 8 : undefined} />
            <Button type="submit" variant="primary" size="lg" className="w-full" loading={f.busy}>
              {f.demo ? "Continue to demo" : signup ? "Create account" : "Sign in"}
            </Button>
          </form>

          {!f.demo && (
            <p className="mt-6 text-center text-sm text-muted">
              {signup ? "Already have an account?" : "New here?"}{" "}
              <button onClick={() => f.setMode(signup ? "signin" : "signup")} className="font-medium text-fg underline decoration-line underline-offset-4 transition hover:decoration-fg">
                {signup ? "Sign in" : "Create an account"}
              </button>
            </p>
          )}
        </div>
      </main>
    </div>
  );
}

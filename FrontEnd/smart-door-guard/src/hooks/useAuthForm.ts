"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { DEMO_MODE } from "@/lib/env";
import { getSupabaseBrowser } from "@/lib/supabase/client";

export type AuthMode = "signin" | "signup";

function friendly(message: string): string {
  if (/invalid login/i.test(message)) return "That email and password don't match.";
  if (/already registered/i.test(message)) return "An account with this email already exists. Try signing in.";
  if (/password/i.test(message) && /characters/i.test(message)) return "Use at least 8 characters for your password.";
  return message;
}

/** All auth logic lives here; the page component only renders. */
export function useAuthForm() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (DEMO_MODE) return router.push("/dashboard");
    if (mode === "signup" && password.length < 8) return setError("Use at least 8 characters for your password.");

    setBusy(true);
    try {
      const supabase = getSupabaseBrowser();
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        router.replace("/dashboard");
        router.refresh();
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
        });
        if (error) throw error;
        if (data.session) {
          router.replace("/dashboard");
          router.refresh();
        } else {
          setNotice("Check your inbox to confirm your email, then sign in.");
          setMode("signin");
        }
      }
    } catch (err) {
      setError(friendly(err instanceof Error ? err.message : "Something went wrong"));
    } finally {
      setBusy(false);
    }
  }

  return { mode, setMode, email, setEmail, password, setPassword, busy, error, notice, submit, demo: DEMO_MODE };
}

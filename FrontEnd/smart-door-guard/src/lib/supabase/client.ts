import { createBrowserClient } from "@supabase/ssr";

/** Browser client (singleton). Uses only the public anon key; RLS protects the data. */
let client: ReturnType<typeof createBrowserClient> | undefined;

export function getSupabaseBrowser() {
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) throw new Error("Supabase is not configured. Copy .env.example to .env.local.");
    client = createBrowserClient(url, key);
  }
  return client;
}

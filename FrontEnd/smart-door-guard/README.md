# Smart Door Guard — web app

Remote arm/disarm, live door · motion · light status, activity log and push alerts for the ESP32 door guard.
Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS v4 · Lucide · Supabase (Auth, Postgres, Realtime) · Vercel.

## Try it in 30 seconds (no Supabase, no hardware)

```bash
npm install
NEXT_PUBLIC_DEMO_MODE=true npm run dev     # Windows PowerShell: $env:NEXT_PUBLIC_DEMO_MODE="true"; npm run dev
```
Open http://localhost:3000/dashboard. A simulated guard reacts to Arm/Disarm, and the demo bar lets you toggle the door, trigger motion, raise an alarm or go offline.

## Project structure

```
proxy.ts                         Next 16 proxy (was middleware): refreshes the session, protects app routes
next.config.ts                   Rewrites /events -> /api/events so the existing firmware URL keeps working
supabase/schema.sql              Tables, RLS, column grants, Realtime, optional pg_cron jobs
src/
  app/
    page.tsx                     Landing
    login/page.tsx               Sign in / sign up
    auth/callback/route.ts       Email-confirmation code exchange
    (app)/                       Authenticated area (shell + providers)
      dashboard|activity|settings/page.tsx, loading.tsx, error.tsx
    api/
      events/route.ts            DEVICE INGEST (ESP32 -> server), returns { ok, state, armed, alarm, command }
      devices/route.ts           Pair a device (key shown once, only its hash is stored)
      devices/[id]/command       Queue arm/disarm
      devices/[id]/rotate-key    Replace the device key
      cron/offline/route.ts      Marks silent devices offline + notifies (called by pg_cron)
      health/route.ts
  components/                    GuardDial, ArmControl, SensorTiles, ActivityFeed, AppShell, ui/* ...
  hooks/                         useGuard (data + realtime), useAuthForm, useToast, useNow
  lib/
    device-logic.ts              Pure, unit-tested rules (payload parsing, commands, notifications)
    api/{types,supabase,demo,unavailable}.ts   One GuardApi interface, three implementations
    supabase/{client,server,admin,proxy}.ts    Browser / server / service-role clients
tests/device-logic.test.ts
```

Logic is separated from UI: components render, hooks own state, `lib/api` talks to the backend, `lib/device-logic.ts` holds the rules.

## Supabase setup

1. Create a project at supabase.com.
2. **SQL Editor** → paste `supabase/schema.sql` → Run.
3. **Authentication → URL Configuration**: Site URL = your Vercel URL; add `http://localhost:3000/**` and `https://YOUR-APP.vercel.app/**` to Redirect URLs.
4. (Optional) **Authentication → Providers → Email**: turn off “Confirm email” for easier testing.
5. **Project Settings → API**: copy the URL, anon key and service-role key into your env vars (see `.env.example`).
6. Offline detection: enable the `pg_cron` and `pg_net` extensions, then run the commented `cron.schedule` block at the bottom of `schema.sql` with your URL and `CRON_SECRET`.

### Security model (RLS)

| Table | Browser (anon/authenticated) | Server (service role) |
|---|---|---|
| `devices` | SELECT own rows; UPDATE only `name` and `ntfy_topic`; DELETE own | all state writes |
| `events` | SELECT / DELETE own | INSERT |
| `device_secrets` | **no access at all** (RLS on, zero policies, privileges revoked) | read/write |

* The anon key is public by design; RLS is what protects data. Never put the service-role key in a `NEXT_PUBLIC_*` variable.
* Device keys are generated server-side, shown once, and stored as SHA-256 hashes.
* Arm/disarm goes through `/api/devices/[id]/command`, which checks ownership with the caller's own session (RLS) before using the service role.
* Realtime `postgres_changes` respects RLS, so users only receive their own rows.

## Firmware: two small changes

1. In `secrets.h`: `#define SERVER_URL "https://YOUR-APP.vercel.app"` (no trailing slash) and `DEVICE_KEY` = the key shown when you pair the device.
2. Vercel is HTTPS-only, so replace the plain HTTP client in `postBody()`:

```cpp
#include <WiFiClientSecure.h>           // add next to #include <HTTPClient.h>

int postBody(const char* body) {
  WiFiClientSecure tls;
  tls.setInsecure();                    // quick start: encrypted but does not verify the server
  HTTPClient http;
  http.setConnectTimeout(HTTP_CONNECT_TIMEOUT_MS);
  http.setTimeout(HTTP_TIMEOUT_MS);
  String url = String(SERVER_URL) + "/events";
  if (!http.begin(tls, url)) return 0;  // <- pass the TLS client
  ...rest unchanged...
```
`setInsecure()` is fine for a first test. For production, pin a root CA with `tls.setCACert(...)` (the ISRG Root X1 certificate for Vercel / Let's Encrypt). Keep `NETWORK_ENABLED` behaviour unchanged: the local alarm never depends on the network.

## Environment variables

See `.env.example`. Required: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`. Optional: `NTFY_SERVER`, `APP_TIMEZONE`.

## Scripts

`npm run dev` · `npm run build` · `npm run typecheck` · `npm test`

## Vercel deployment checklist

1. [ ] Push the project to a GitHub repository (`.env*` files are git-ignored).
2. [ ] Vercel → **Add New → Project** → import the repo (framework auto-detected: Next.js).
3. [ ] **Environment Variables** (Production + Preview): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `NTFY_SERVER`, `APP_TIMEZONE`. Leave `NEXT_PUBLIC_DEMO_MODE` unset or `false`.
4. [ ] Deploy. Open `https://YOUR-APP.vercel.app/api/health` → `{"ok":true,...}`.
5. [ ] Supabase → Authentication → URL Configuration: set Site URL and Redirect URLs to the deployed domain.
6. [ ] Sign up in the app → **Settings → Pair a guard** → copy `SERVER_URL` and `DEVICE_KEY` into the firmware, apply the HTTPS patch, flash.
7. [ ] Confirm the dashboard turns “Live” and shows the guard’s check-in within ~30 s.
8. [ ] Enter a hard-to-guess ntfy topic in Settings and subscribe to it in the ntfy phone app.
9. [ ] Schedule the `pg_cron` offline check with the deployed URL and your `CRON_SECRET`.
10. [ ] (Optional) Add a custom domain and update the Supabase redirect URLs.

## Notes and limits

* Remote commands are delivered in the device's next response (heartbeat ≈ every 30 s) and expire after 5 minutes.
* The device is online if it reported within 120 s.
* Add rate limiting (Vercel Firewall or Upstash) in front of `/api/events` and `/api/devices` before exposing the app widely.

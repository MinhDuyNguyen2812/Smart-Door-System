# Smart Door Alarm Guard

A DIY smart door alarm built around an ESP32. It sounds a local siren on its own, and (optionally) reports to a backend so you can arm or disarm it remotely, watch the door live and get push alerts.
Click "view raw" in "Smart_Door_Alarm_Device_Demonstration.mp4" to watch we demonstrate our device!
[https://github.com/MinhDuyNguyen2812/Smart-Door-System/blob/main/Door_Smart_Alarm_Device_Demonstration_Video.mp4](https://github.com/MinhDuyNguyen2812/Smart-Door-System/blob/main/Door_Smart_Alarm_Device_Demonstration_Video.mp4)
```
 ┌──────────────── at the door ────────────────┐         ┌──────── cloud / home server ────────┐        ┌── you ──┐
 │ reed switch · PIR · photodiode · button     │  HTTP   │  Express + SQLite   (v1, local)      │  push  │  ntfy   │
 │ buzzer · red / green LED                    │ ──────► │  or                                  │ ─────► │  phone  │
 │ FireBeetle 2 ESP32-UE  (works offline too)  │ ◄────── │  Next.js + Supabase (v2, Vercel)     │        └─────────┘
 └─────────────────────────────────────────────┘ command └──────────────┬───────────────────────┘        ┌── web ──┐
                                                                        └── realtime dashboard ────────► │ browser │
                                                                                                        └─────────┘
```

## Contents

1. [How the product works](#how-the-product-works)
2. [Hardware](#hardware)
3. [Firmware](#firmware)
4. [Backend v1: Express + SQLite](#backend-v1-express--sqlite)
5. [Web app v2: Next.js + Supabase](#web-app-v2-nextjs--supabase)
6. [Device ↔ server protocol](#device--server-protocol)
7. [Security notes](#security-notes)
8. [Project history](#project-history)
9. [Known issues](#known-issues)
10. [Suggested repository layout](#suggested-repository-layout)

---

## How the product works

The device is the **source of truth**. It runs a three-state machine and keeps working with no Wi-Fi at all; the network only reports what already happened and can ask the device to change state.

| State | LEDs / buzzer | Meaning |
|---|---|---|
| **DISARMED** | green on, silent | Nothing is watched. |
| **ARMED** | red on | Door (reed switch) and motion (PIR) are watched. After arming there is a 10 s exit delay (red blinks slowly). |
| **ALARM** | buzzer sounds, red blinks fast | A sensor fired. |

**Transitions**

- DISARMED → ARMED: push button, **or** the room goes dark (light sensor), **or** a remote *arm* command.
- ARMED → ALARM: the door opens (reed switch loses its magnet) **or** the PIR detects motion (ignored for 60 s after power-up while it warms up).
- ALARM → ARMED: the door is closed again and the siren has sounded for at least 10 s.
- ARMED / ALARM → DISARMED: push button **or** a remote *disarm* command.

**Networking never blocks the alarm.** All network work runs in a separate FreeRTOS task on core 0. If Wi-Fi drops or the server is down, the siren, LEDs, button and sensors behave exactly the same. Events are queued (up to 16) and sent when the connection returns, each tagged with its age so the server knows they were delayed. A heartbeat is sent every 30 s.

**Remote control** uses a polling model: you press *Arm* in the web app, the server queues the command (expires after 5 minutes), and the device receives it in the response to its next heartbeat or event (so up to about 30 s), executes it, and reports the new state. The command is cleared once the reported state matches. Local actions win: a remote command is ignored for 2 s after a local change to avoid ping-pong.

**Notifications** say *what* happened and *why* (which sensor): armed/disarmed (button, dark, remote), door opened/closed, alarm (door or motion), alarm ended, device restarted, device offline (no report for 120 s) and back online.

---

## Hardware

| Part | Role |
|---|---|
| DFRobot **FireBeetle 2 ESP32-UE (N16R2)** | Microcontroller (Arduino IDE board: *ESP32 Dev Module*) |
| Littelfuse **59140-010** reed switch + magnet | Door open/closed |
| Panasonic **PaPIRs EKMB1107111** | Motion (PIR) |
| Photodiode + resistor | Ambient light (auto-arm in the dark) |
| Murata **PKM22EPP-40** piezo buzzer | Siren (4 kHz PWM) |
| Push button | Arm / disarm on the device |
| Red LED, green LED (+ series resistors) | State indication |

**Pin map** (GPIO number, FireBeetle silk label):

| Function | GPIO | Label | Notes |
|---|---|---|---|
| Red LED | 25 | D2 | via resistor |
| Green LED | 26 | D3 | via resistor |
| Push button | 14 | D6 | to GND, internal pull-up |
| Buzzer | 13 | D7 | |
| Light sensor | 36 | A0 | ADC1; GPIO36 is not confirmed by DFRobot's pin table |
| PIR output | 4 | D12 | no pull-up (the sensor can only source ~100 µA) |
| Reed switch | 12 | D13 | to GND, internal pull-up |

All parts run at 3.3 V logic. **This project does not involve mains voltage; do not connect anything to 230 V.**

---

## Firmware

File: `firmware/Door_Alarm/Door_Alarm.ino` (Arduino IDE, English comments and serial messages).

1. Install the ESP32 board package, select **ESP32 Dev Module** and the correct COM port.
2. Copy `secrets.h.example` to `secrets.h` (same folder as the sketch) and fill it in:
   ```cpp
   #define WIFI_SSID     "your 2.4 GHz network"
   #define WIFI_PASSWORD "your password"
   #define SERVER_URL    "http://192.168.0.100:8000"   // no trailing slash
   #define DEVICE_KEY    "your device key"
   ```
3. Upload. If the upload hangs on *Connecting…*, hold **BOOT** while it connects.
4. Open Serial Monitor at 115200.

Tunables at the top of the sketch: `DARK_BELOW`, `AUTO_ARM_IN_DARK`, `REARM_WHILE_DARK`, `EXIT_DELAY_MS`, `MOTION_WARMUP_MS`, `ALARM_MIN_MS`, `HEARTBEAT_MS`, and `NETWORK_ENABLED` (set `false` to run fully offline for debugging).

Pitfall worth remembering: the Arduino IDE auto-generates function prototypes, so custom types must be declared before the first function and should not appear in function parameters.

**HTTPS (required for Vercel).** The sketch uses a plain `HTTPClient`. Vercel only serves HTTPS, so in `postBody()` use a TLS client:

```cpp
#include <WiFiClientSecure.h>

int postBody(const char* body) {
  WiFiClientSecure tls;
  tls.setInsecure();                      // quick start; pin a root CA with tls.setCACert() for production
  HTTPClient http;
  // ...timeouts unchanged...
  if (!http.begin(tls, url)) return 0;    // pass the TLS client
  // ...rest unchanged...
}
```

---

## Backend v1: Express + SQLite

Folder: `backend-express/` (`server.js`, `package.json`). Good for a home network or a small VPS.

```bash
npm install            # better-sqlite3 ^13 (needs Node 22+; prebuilt binaries exist for current Node)
DEVICE_KEY=... ADMIN_KEY=... NTFY_URL=https://ntfy.sh/your-topic node server.js
```

| Variable | Purpose |
|---|---|
| `DEVICE_KEY` | Must equal the key in the firmware's `secrets.h` |
| `ADMIN_KEY` | Protects `/arm`, `/disarm`, `/test-notify` |
| `NTFY_URL` | ntfy topic URL for push notifications |
| `PORT`, `DB_PATH`, `OFFLINE_AFTER`, `COMMAND_TTL`, `TIMEZONE` | Optional (defaults: 8000, local SQLite file, 120 s, 300 s) |

Endpoints: `POST /events` (device), `GET /events`, `GET /status`, `POST /arm`, `POST /disarm`, `POST /test-notify`, `GET /health`.

Windows tip: if `npm` is blocked by PowerShell's execution policy, use `npm.cmd` or run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

---

## Web app v2: Next.js + Supabase

Folder: `web/`. A premium, mobile-first dashboard with light and dark themes.

**Stack:** Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS v4 · Lucide · Supabase (Auth, Postgres, Realtime) · Vercel · Vitest.

**Features**

- Sign up / sign in / sign out (Supabase Auth, email + password).
- **Guard Dial**: the hero element. It scans while armed, pulses during an alarm and dims when the device is offline.
- Remote **Arm / Disarm** with a visible "waiting for the guard to check in" state.
- Live tiles: door (animated), motion, light level, Wi-Fi signal and uptime.
- Activity log: grouped by day, filterable (All / Alarms / Door / System), paginated.
- Settings: rename device, ntfy topic, rotate device key, clear history, remove device, theme.
- Device pairing: the key is generated server-side, shown **once**, and only its SHA-256 hash is stored.
- Skeleton loaders, empty states, graceful error screens; realtime with a polling fallback.
- **Demo mode** (`NEXT_PUBLIC_DEMO_MODE=true`): a simulated device so the whole UI works without Supabase or hardware.

**Run locally**

```bash
cd web
npm install
cp .env.example .env.local        # Windows: Copy-Item .env.example .env.local
# fill in the Supabase values, then:
npm run dev
```

**Supabase setup**

1. Create a project; open **SQL Editor** and run `web/supabase/schema.sql`.
2. **Authentication → URL Configuration**: set the Site URL and add `http://localhost:3000/**` and your Vercel URL as redirect URLs.
3. Copy the project URL, the publishable (anon) key and the secret (service-role) key into `.env.local`.
4. Optional offline detection: enable `pg_cron` and `pg_net`, then run the commented `cron.schedule` block at the bottom of `schema.sql`.

**Environment variables** (`web/.env.example`)

| Variable | Scope | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | public | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | public | Publishable key (safe because of RLS) |
| `SUPABASE_SERVICE_ROLE_KEY` | **secret, server only** | Used by `/api/events` to write device data |
| `CRON_SECRET` | secret | Shared secret for `/api/cron/offline` |
| `NTFY_SERVER`, `APP_TIMEZONE` | optional | Push server and time zone |
| `NEXT_PUBLIC_DEMO_MODE` | optional | `true` for the built-in simulator |

**Deploy to Vercel**

1. Push the repository to GitHub.
2. Vercel → *Add New → Project* → import it, and set the **Root Directory** to `web`.
3. Add the environment variables above (Production and Preview).
4. Deploy and check `https://YOUR-APP.vercel.app/api/health`.
5. Update the Supabase redirect URLs, sign up, pair a device, put `SERVER_URL` and `DEVICE_KEY` into `secrets.h`, apply the HTTPS patch and flash.
6. Schedule the `pg_cron` offline check with your URL and `CRON_SECRET`.

**Architecture notes**

- `proxy.ts` (Next 16's replacement for `middleware.ts`) refreshes the session and protects app routes.
- `next.config.ts` rewrites `/events` to `/api/events`, so the firmware's existing URL keeps working.
- UI components render, hooks own state (`useGuard`), `lib/api/` is one interface with three implementations (Supabase, demo, "unavailable"), and `lib/device-logic.ts` holds pure, unit-tested rules (payload parsing, command resolution, notification text).
- Run `npm run typecheck`, `npm test` and `npm run build` before deploying.

---

## Device ↔ server protocol

`POST /events` with header `X-API-Key: <device key>` and a JSON body:

```json
{ "type": "state", "state": "ARMED", "reason": "button",
  "door": "closed", "motion": false, "light": 820, "dark": false,
  "rssi": -58, "uptime": 123, "age": 0 }
```

- `type`: `state` (state change), `door` (door opened/closed) or `heartbeat`.
- `state`: `DISARMED` | `ARMED` | `ALARM`.
- `reason` (for `state`): `button`, `dark`, `remote`, `boot`, `door`, `motion`, `door_closed`.
- `door`: `opened` | `closed`. `light`: 0–4095. `age`: seconds since the event happened (non-zero when it was queued while offline).

Response:

```json
{ "ok": true, "state": "ARMED", "armed": true, "alarm": false, "command": null }
```

`command` is `"arm"`, `"disarm"` or `null`. A device is considered offline after 120 s without a report.

---

## Security notes

- **Never commit secrets.** Add these to `.gitignore` before the first push: `secrets.h`, `.env`, `.env.local`, `node_modules/`, `.next/`, and any SQLite database file.
- Commit `secrets.h.example` and `.env.example` with placeholder values only.
- The Supabase service-role key bypasses Row Level Security: server only, never in a `NEXT_PUBLIC_*` variable, never in the browser.
- RLS: users can read their own devices and events; the browser can only update a device's `name` and `ntfy_topic`; `device_secrets` has no browser access at all.
- ntfy topics are effectively passwords on the public server: use a long random name.
- Add rate limiting in front of `/api/events` and `/api/devices` before exposing the app widely.
- Hardware safety: everything is 3.3 V / USB powered. Mains wiring is out of scope.

## Project history

1. **Bring-up** on the FireBeetle 2 board: boot-mode and upload issues solved (hold BOOT, correct board and pin mapping), first LED blink.
2. **Component-by-component tests:** LEDs, push button, buzzer, PIR, photodiode and reed switch each got their own test sketch. A faulty push button and a wrong pin assumption (an input-only GPIO used for analog) were found and fixed along the way.
3. **Final standalone firmware** with the ARMED / DISARMED / ALARM logic, auto-arm in the dark, exit delay and motion warm-up.
4. **Wi-Fi + HTTP integration** in a separate core-0 task with an event queue and back-off, so the local alarm is independent of the network.
5. **Express + SQLite backend** that treats the device as source of truth, with ntfy notifications and a queued remote-command mechanism.
6. **English translation** of all serial output and comments in the firmware.
7. **Web front-end** (Next.js + Supabase + Vercel) with auth, realtime dashboard, remote arm/disarm, activity log, pairing and settings.

## Known issues

- The PIR is less sensitive than expected; give it time to warm up and test at a distance of 1–2 m.
- GPIO36 on the FireBeetle's A0 label is not confirmed by DFRobot's documentation.
- The firmware needs the HTTPS patch above before it can talk to Vercel.
- Remote commands have up to about 30 s latency by design (polling model).

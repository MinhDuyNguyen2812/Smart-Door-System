import { commandText, isOnline } from "../device-logic";
import type { Device, DeviceCommand, GuardEvent, GuardState } from "../types";
import { ApiError, type GuardApi, type Subscription } from "./types";

const MIN = 60_000;

/** In-browser simulator so the whole UI can be explored without Supabase or hardware. */
export function createDemoApi(): GuardApi {
  const now = Date.now();
  const iso = (t: number) => new Date(t).toISOString();
  let nextId = 100;
  let device: Device = {
    id: "demo-device",
    owner_id: "demo",
    name: "Front door",
    key_prefix: "sdg_Demo",
    ntfy_topic: "door-guard-demo",
    state: "DISARMED",
    door: "closed",
    motion: false,
    light: 2310,
    dark: false,
    rssi: -58,
    uptime_s: 86_400 + 5_400,
    last_seen: iso(now),
    online: true,
    pending_command: null,
    command_at: null,
    created_at: iso(now - 30 * 24 * 60 * MIN),
  };

  const ev = (ago: number, kind: GuardEvent["kind"], message: string, state: GuardState | null = null, reason: string | null = null): GuardEvent => ({
    id: nextId++,
    device_id: device.id,
    owner_id: "demo",
    kind,
    state,
    reason,
    door: null,
    motion: null,
    light: null,
    message,
    created_at: iso(now - ago * MIN),
  });

  let events: GuardEvent[] = [
    ev(14, "state", "Disarmed via push button", "DISARMED", "button"),
    ev(95, "door", "Door opened while armed", "ARMED"),
    ev(96, "alarm", "Alarm triggered by door sensor (reed switch)", "ALARM", "door"),
    ev(240, "state", "Armed via light sensor (room went dark)", "ARMED", "dark"),
    ev(262, "command", "Arm requested from the app"),
    ev(1_300, "online", "Device back online"),
    ev(1_340, "offline", "Device went offline"),
    ev(1_800, "door", "Door closed"),
    ev(1_805, "door", "Door opened while disarmed"),
    ev(2_900, "boot", "Device restarted - disarmed", "DISARMED", "boot"),
  ].sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at));

  let handlers: Subscription | null = null;
  const timers: ReturnType<typeof setTimeout>[] = [];
  let heartbeat: ReturnType<typeof setInterval> | null = null;

  const push = (d: Partial<Device>) => {
    device = { ...device, ...d };
    handlers?.onDevice(device);
  };
  const log = (kind: GuardEvent["kind"], message: string, state: GuardState | null = device.state, reason: string | null = null) => {
    const e: GuardEvent = { ...ev(0, kind, message, state, reason), created_at: new Date().toISOString() };
    events = [e, ...events];
    handlers?.onEvent(e);
  };

  const setState = (state: GuardState, reason: string) => {
    if (state === device.state) return;
    const message =
      state === "ALARM"
        ? `Alarm triggered by ${reason === "door" ? "door sensor (reed switch)" : "motion sensor (PIR)"}`
        : `${state === "ARMED" ? "Armed" : "Disarmed"} via ${reason === "remote" ? "remote command" : "push button"}`;
    push({ state, pending_command: null, command_at: null, last_seen: new Date().toISOString(), online: true });
    log(state === "ALARM" ? "alarm" : "state", message, state, reason);
  };

  return {
    async listDevices() {
      await new Promise((r) => setTimeout(r, 650));
      return [device];
    },
    async listEvents(_id, { limit, before }) {
      await new Promise((r) => setTimeout(r, 350));
      const list = before ? events.filter((e) => e.created_at < before) : events;
      return list.slice(0, limit);
    },
    subscribe(h) {
      handlers = h;
      h.onStatus("live");
      heartbeat = setInterval(() => {
        if (!isOnline(device.last_seen) && device.online === false) return;
        push({ last_seen: new Date().toISOString(), online: true, rssi: -56 - Math.round(Math.random() * 6), light: Math.max(0, Math.min(4095, device.light + Math.round((Math.random() - 0.5) * 80))), uptime_s: (device.uptime_s ?? 0) + 5 });
      }, 5_000);
      return () => {
        handlers = null;
        if (heartbeat) clearInterval(heartbeat);
        timers.forEach(clearTimeout);
      };
    },
    async sendCommand(_id: string, command: DeviceCommand) {
      await new Promise((r) => setTimeout(r, 300));
      push({ pending_command: command, command_at: new Date().toISOString() });
      log("command", commandText(command), device.state);
      timers.push(setTimeout(() => setState(command === "arm" ? "ARMED" : "DISARMED", "remote"), 4_000));
    },
    async pairDevice(name) {
      await new Promise((r) => setTimeout(r, 500));
      if (name.toLowerCase() === "fail") throw new ApiError("Demo: simulated failure");
      return { id: `demo-${nextId++}`, key: "sdg_DEMO_ONLY_KEY_NOT_REAL_0000000000000" };
    },
    async rotateKey() {
      await new Promise((r) => setTimeout(r, 400));
      return "sdg_DEMO_ROTATED_KEY_NOT_REAL_00000000000";
    },
    async updateDevice(_id, patch) {
      push(patch);
    },
    async removeDevice() {
      throw new ApiError("Demo mode: the demo device cannot be removed.");
    },
    async clearEvents() {
      events = [];
    },
    async signOut() {
      if (typeof window !== "undefined") window.location.assign("/");
    },
    async userEmail() {
      return "demo@doorguard.app";
    },
    simulate(kind) {
      const stamp = new Date().toISOString();
      if (kind === "door") {
        const opened = device.door === "closed";
        push({ door: opened ? "opened" : "closed", last_seen: stamp });
        log("door", opened ? `Door opened while ${device.state.toLowerCase()}` : "Door closed");
        if (opened && device.state === "ARMED") timers.push(setTimeout(() => setState("ALARM", "door"), 600));
      } else if (kind === "motion") {
        push({ motion: true, last_seen: stamp });
        timers.push(setTimeout(() => push({ motion: false }), 4_000));
        if (device.state === "ARMED") timers.push(setTimeout(() => setState("ALARM", "motion"), 600));
      } else if (kind === "alarm") {
        setState("ALARM", "door");
      } else {
        push({ online: false, last_seen: iso(Date.now() - 5 * MIN) });
        log("offline", "Device went offline");
      }
    },
  };
}

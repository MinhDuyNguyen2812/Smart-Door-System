import type {
  Device,
  DeviceCommand,
  DevicePayload,
  DoorState,
  EventKind,
  GuardState,
} from "./types";

export const OFFLINE_AFTER_S = 120;
export const COMMAND_TTL_S = 300;

const STATES: readonly GuardState[] = ["DISARMED", "ARMED", "ALARM"];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function num(v: unknown, min: number, max: number): number | null {
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  return Math.min(max, Math.max(min, Math.round(v)));
}

function normalizeDoor(v: unknown): DoorState | null {
  if (v === "opened" || v === "open") return "opened";
  if (v === "closed" || v === "close") return "closed";
  return null;
}

/** Validate and normalise whatever the device sent. Returns null when the body is unusable. */
export function parsePayload(body: unknown): DevicePayload | null {
  if (!isRecord(body)) return null;
  const rawType = body.type;
  const type: DevicePayload["type"] | null =
    rawType === "state" || rawType === "door" || rawType === "heartbeat"
      ? rawType
      : rawType === "opened" || rawType === "closed"
        ? "door" // legacy firmware
        : null;
  if (!type) return null;

  const state = typeof body.state === "string" ? (body.state.toUpperCase() as GuardState) : null;
  if (!state || !STATES.includes(state)) return null;

  const door = normalizeDoor(body.door) ?? (rawType === "opened" || rawType === "closed" ? normalizeDoor(rawType) : null);
  if (!door) return null;

  return {
    type,
    state,
    reason: typeof body.reason === "string" ? body.reason.slice(0, 20) : null,
    door,
    motion: body.motion === true,
    light: num(body.light, 0, 4095) ?? 0,
    dark: body.dark === true,
    rssi: num(body.rssi, -127, 0),
    uptime: num(body.uptime, 0, Number.MAX_SAFE_INTEGER),
    age: num(body.age, 0, 86_400) ?? 0,
  };
}

export function isOnline(lastSeen: string | null, now: number = Date.now()): boolean {
  if (!lastSeen) return false;
  return now - new Date(lastSeen).getTime() <= OFFLINE_AFTER_S * 1000;
}

const target = (cmd: DeviceCommand): GuardState => (cmd === "arm" ? "ARMED" : "DISARMED");

/**
 * Decide what to tell the device in this response, and whether to clear the queue.
 * A command is delivered until the device's reported state matches the target or the TTL expires.
 */
export function resolveCommand(
  device: Pick<Device, "pending_command" | "command_at">,
  reportedState: GuardState,
  now: number = Date.now(),
): { command: DeviceCommand | null; clear: boolean } {
  const cmd = device.pending_command;
  if (!cmd) return { command: null, clear: false };
  const expired = !device.command_at || now - new Date(device.command_at).getTime() > COMMAND_TTL_S * 1000;
  const satisfied = reportedState === target(cmd) || (cmd === "arm" && reportedState === "ALARM");
  if (expired || satisfied) return { command: null, clear: true };
  return { command: cmd, clear: false };
}

export interface Notification {
  title: string;
  body: string;
  priority: 1 | 2 | 3 | 4 | 5;
  tags: string[];
}

export interface LogEntry {
  kind: EventKind;
  message: string;
}

const REASON_TEXT: Record<string, string> = {
  button: "push button",
  dark: "light sensor (room went dark)",
  remote: "remote command",
  boot: "device start-up",
  door: "door sensor (reed switch)",
  motion: "motion sensor (PIR)",
  door_closed: "door closed again",
};
export const reasonText = (r: string | null): string => (r ? (REASON_TEXT[r] ?? r) : "unknown source");

const STATE_TEXT: Record<GuardState, string> = { DISARMED: "Disarmed", ARMED: "Armed", ALARM: "ALARM" };
export const stateText = (s: GuardState): string => STATE_TEXT[s];

function delayed(p: DevicePayload): string {
  return p.age >= 10 ? ` (reported ${p.age}s late)` : "";
}

/** Turn the difference between the previous record and the new report into a log entry and optional push. */
export function describeChange(
  prev: Pick<Device, "state" | "door" | "online" | "last_seen"> | null,
  next: DevicePayload,
): { log: LogEntry | null; notify: Notification | null; cameBackOnline: boolean; restarted: boolean } {
  const cameBackOnline = !!prev && prev.last_seen !== null && !prev.online;
  const restarted = next.reason === "boot";

  if (next.type === "state" && (!prev || prev.state !== next.state || restarted)) {
    const src = reasonText(next.reason);
    if (next.state === "ALARM") {
      const doorTrigger = next.reason === "door";
      return {
        log: { kind: "alarm", message: `Alarm triggered by ${src}` },
        notify: {
          title: "ALARM - intrusion detected",
          body: `Triggered by ${src}. Door is ${next.door}.${delayed(next)}`,
          priority: 5,
          tags: ["rotating_light", doorTrigger ? "door" : "warning"],
        },
        cameBackOnline,
        restarted,
      };
    }
    if (restarted) {
      return {
        log: { kind: "boot", message: `Device restarted - ${stateText(next.state).toLowerCase()}` },
        notify: { title: "Device restarted", body: `Now ${stateText(next.state).toLowerCase()}. Door is ${next.door}.`, priority: 3, tags: ["arrows_counterclockwise"] },
        cameBackOnline,
        restarted,
      };
    }
    const wasAlarm = prev?.state === "ALARM";
    const verb = next.state === "ARMED" ? "Armed" : wasAlarm ? "Alarm ended - disarmed" : "Disarmed";
    return {
      log: { kind: "state", message: `${verb} via ${reasonText(next.reason)}` },
      notify: {
        title: next.state === "ARMED" ? "Armed" : "Disarmed",
        body: `${verb} via ${reasonText(next.reason)}. Door is ${next.door}.${delayed(next)}`,
        priority: next.state === "ARMED" ? 3 : 2,
        tags: [next.state === "ARMED" ? "lock" : "unlock"],
      },
      cameBackOnline,
      restarted,
    };
  }

  if (next.type === "door" && (!prev || prev.door !== next.door)) {
    const opened = next.door === "opened";
    return {
      log: { kind: "door", message: opened ? `Door opened while ${stateText(next.state).toLowerCase()}` : "Door closed" },
      notify: {
        title: opened ? "Door opened" : "Door closed",
        body: `The door was ${next.door} (device is ${stateText(next.state).toLowerCase()}).${delayed(next)}`,
        priority: opened && next.state !== "DISARMED" ? 4 : 2,
        tags: [opened ? "door" : "closed_lock_with_key"],
      },
      cameBackOnline,
      restarted,
    };
  }

  return { log: null, notify: null, cameBackOnline, restarted };
}

export function commandText(cmd: DeviceCommand): string {
  return cmd === "arm" ? "Arm requested from the app" : "Disarm requested from the app";
}

/** Human-friendly signal strength from RSSI (dBm). */
export function signalQuality(rssi: number | null): { bars: 0 | 1 | 2 | 3 | 4; label: string } {
  if (rssi === null) return { bars: 0, label: "No signal data" };
  if (rssi >= -55) return { bars: 4, label: "Excellent" };
  if (rssi >= -67) return { bars: 3, label: "Good" };
  if (rssi >= -78) return { bars: 2, label: "Fair" };
  return { bars: 1, label: "Weak" };
}

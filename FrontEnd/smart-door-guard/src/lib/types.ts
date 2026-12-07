export type GuardState = "DISARMED" | "ARMED" | "ALARM";
export type DoorState = "opened" | "closed";
export type DeviceCommand = "arm" | "disarm";
export type EventKind = "state" | "door" | "alarm" | "command" | "online" | "offline" | "boot" | "info";
export type Reason = "button" | "dark" | "remote" | "boot" | "door" | "motion" | "door_closed";

export interface Device {
  id: string;
  owner_id: string;
  name: string;
  key_prefix: string;
  ntfy_topic: string | null;
  state: GuardState;
  door: DoorState;
  motion: boolean;
  light: number;
  dark: boolean;
  rssi: number | null;
  uptime_s: number | null;
  last_seen: string | null;
  online: boolean;
  pending_command: DeviceCommand | null;
  command_at: string | null;
  created_at: string;
}

export interface GuardEvent {
  id: number;
  device_id: string;
  owner_id: string;
  kind: EventKind;
  state: GuardState | null;
  reason: string | null;
  door: DoorState | null;
  motion: boolean | null;
  light: number | null;
  message: string;
  created_at: string;
}

/** What the ESP32 posts to /events. */
export interface DevicePayload {
  type: "state" | "door" | "heartbeat";
  state: GuardState;
  reason: string | null;
  door: DoorState;
  motion: boolean;
  light: number;
  dark: boolean;
  rssi: number | null;
  uptime: number | null;
  age: number;
}

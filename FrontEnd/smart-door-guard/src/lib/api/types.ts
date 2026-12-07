import type { Device, DeviceCommand, GuardEvent } from "../types";

export type RealtimeStatus = "connecting" | "live" | "offline";

export interface Subscription {
  onDevice(d: Device): void;
  onDeviceRemoved(id: string): void;
  onEvent(e: GuardEvent): void;
  onStatus(s: RealtimeStatus): void;
}

export interface DevicePatch {
  name?: string;
  ntfy_topic?: string | null;
}

/** Everything the UI needs from a backend. Implemented by Supabase and by the demo simulator. */
export interface GuardApi {
  listDevices(): Promise<Device[]>;
  listEvents(deviceId: string, opts: { limit: number; before?: string }): Promise<GuardEvent[]>;
  subscribe(handlers: Subscription): () => void;
  sendCommand(deviceId: string, command: DeviceCommand): Promise<void>;
  pairDevice(name: string): Promise<{ id: string; key: string }>;
  rotateKey(deviceId: string): Promise<string>;
  updateDevice(deviceId: string, patch: DevicePatch): Promise<void>;
  removeDevice(deviceId: string): Promise<void>;
  clearEvents(deviceId: string): Promise<void>;
  signOut(): Promise<void>;
  userEmail(): Promise<string | null>;
  /** Demo only. */
  simulate?(kind: "door" | "motion" | "alarm" | "offline"): void;
}

export class ApiError extends Error {}

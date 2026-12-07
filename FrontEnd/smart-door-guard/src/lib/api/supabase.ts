import type { SupabaseClient } from "@supabase/supabase-js";
import type { Device, DeviceCommand, GuardEvent } from "../types";
import { ApiError, type DevicePatch, type GuardApi, type Subscription } from "./types";

const DEVICE_COLUMNS =
  "id, owner_id, name, key_prefix, ntfy_topic, state, door, motion, light, dark, rssi, uptime_s, last_seen, online, pending_command, command_at, created_at";

async function post<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new ApiError(json.error ?? `Request failed (${res.status})`);
  return json;
}

function fail(error: { message: string } | null): void {
  if (error) throw new ApiError(error.message);
}

/** Reads and simple writes go straight to Supabase (protected by RLS); privileged writes go through route handlers. */
export function createSupabaseApi(supabase: SupabaseClient): GuardApi {
  return {
    async listDevices() {
      const { data, error } = await supabase.from("devices").select(DEVICE_COLUMNS).order("created_at", { ascending: true });
      fail(error);
      return (data ?? []) as Device[];
    },

    async listEvents(deviceId, { limit, before }) {
      let q = supabase.from("events").select("*").eq("device_id", deviceId).order("created_at", { ascending: false }).limit(limit);
      if (before) q = q.lt("created_at", before);
      const { data, error } = await q;
      fail(error);
      return (data ?? []) as GuardEvent[];
    },

    subscribe(h: Subscription) {
      h.onStatus("connecting");
      const channel = supabase
        .channel("guard-live")
        .on("postgres_changes", { event: "*", schema: "public", table: "devices" }, (p) => {
          if (p.eventType === "DELETE") h.onDeviceRemoved((p.old as { id: string }).id);
          else h.onDevice(p.new as Device);
        })
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "events" }, (p) => h.onEvent(p.new as GuardEvent))
        .subscribe((status) => {
          if (status === "SUBSCRIBED") h.onStatus("live");
          else if (status === "CLOSED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT") h.onStatus("offline");
        });
      return () => {
        void supabase.removeChannel(channel);
      };
    },

    async sendCommand(deviceId: string, command: DeviceCommand) {
      await post(`/api/devices/${deviceId}/command`, { command });
    },

    pairDevice: (name) => post<{ id: string; key: string }>("/api/devices", { name }),

    async rotateKey(deviceId) {
      const { key } = await post<{ key: string }>(`/api/devices/${deviceId}/rotate-key`);
      return key;
    },

    async updateDevice(deviceId: string, patch: DevicePatch) {
      const { error } = await supabase.from("devices").update(patch).eq("id", deviceId);
      fail(error);
    },

    async removeDevice(deviceId) {
      const { error } = await supabase.from("devices").delete().eq("id", deviceId);
      fail(error);
    },

    async clearEvents(deviceId) {
      const { error } = await supabase.from("events").delete().eq("device_id", deviceId);
      fail(error);
    },

    async signOut() {
      const { error } = await supabase.auth.signOut();
      fail(error);
    },

    async userEmail() {
      const { data } = await supabase.auth.getUser();
      return data.user?.email ?? null;
    },
  };
}

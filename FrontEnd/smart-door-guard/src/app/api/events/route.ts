import { after, NextResponse, type NextRequest } from "next/server";
import { describeChange, isOnline, parsePayload, resolveCommand } from "@/lib/device-logic";
import { hashKey } from "@/lib/keys";
import { sendPush } from "@/lib/notify";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { Device } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * Device ingest endpoint. The ESP32 posts here (as /events, see next.config.ts rewrite).
 * Response contract is unchanged: { ok, state, armed, alarm, command }.
 */
export async function POST(req: NextRequest) {
  const key = req.headers.get("x-api-key");
  if (!key) return NextResponse.json({ ok: false, error: "missing key" }, { status: 401 });

  const payload = parsePayload(await req.json().catch(() => null));
  if (!payload) return NextResponse.json({ ok: false, error: "bad payload" }, { status: 400 });

  const admin = getSupabaseAdmin();
  const { data: secret } = await admin.from("device_secrets").select("device_id").eq("key_hash", hashKey(key)).maybeSingle();
  if (!secret) return NextResponse.json({ ok: false, error: "invalid key" }, { status: 401 });

  const { data } = await admin.from("devices").select("*").eq("id", secret.device_id).single();
  const device = data as Device | null;
  if (!device) return NextResponse.json({ ok: false, error: "unknown device" }, { status: 404 });

  const now = Date.now();
  const prev = { state: device.state, door: device.door, last_seen: device.last_seen, online: isOnline(device.last_seen, now) };
  const change = describeChange(prev, payload);
  const cmd = resolveCommand(device, payload.state, now);

  const { error } = await admin
    .from("devices")
    .update({
      state: payload.state,
      door: payload.door,
      motion: payload.motion,
      light: payload.light,
      dark: payload.dark,
      rssi: payload.rssi,
      uptime_s: payload.uptime,
      last_seen: new Date(now).toISOString(),
      online: true,
      ...(cmd.clear ? { pending_command: null, command_at: null } : {}),
    })
    .eq("id", device.id);
  if (error) {
    console.error("device update failed", error);
    return NextResponse.json({ ok: false, error: "storage error" }, { status: 503 });
  }

  const rows: Array<{ kind: string; message: string }> = [];
  if (change.cameBackOnline) rows.push({ kind: "online", message: "Device back online" });
  if (change.log) rows.push(change.log);
  if (rows.length) {
    await admin.from("events").insert(
      rows.map((r) => ({
        device_id: device.id,
        owner_id: device.owner_id,
        kind: r.kind,
        state: payload.state,
        reason: payload.reason,
        door: payload.door,
        motion: payload.motion,
        light: payload.light,
        message: r.message,
      })),
    );
  }

  if (change.notify || change.cameBackOnline) {
    after(async () => {
      if (change.cameBackOnline) {
        await sendPush(device.ntfy_topic, { title: "Device back online", body: `${device.name} is reachable again.`, priority: 3, tags: ["white_check_mark"] });
      }
      if (change.notify) await sendPush(device.ntfy_topic, change.notify);
    });
  }

  return NextResponse.json({
    ok: true,
    state: payload.state,
    armed: payload.state !== "DISARMED",
    alarm: payload.state === "ALARM",
    command: cmd.command,
  });
}

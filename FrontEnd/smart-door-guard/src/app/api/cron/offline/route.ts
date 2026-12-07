import { NextResponse, type NextRequest } from "next/server";
import { OFFLINE_AFTER_S } from "@/lib/device-logic";
import { safeEqual } from "@/lib/keys";
import { sendPush } from "@/lib/notify";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** Called every minute by pg_cron (see supabase/schema.sql). Marks silent devices offline and notifies once. */
async function handle(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || !safeEqual(secret, given)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const admin = getSupabaseAdmin();
  const cutoff = new Date(Date.now() - OFFLINE_AFTER_S * 1000).toISOString();
  const { data: stale } = await admin.from("devices").select("id, owner_id, name, ntfy_topic, state").eq("online", true).lt("last_seen", cutoff);

  for (const d of stale ?? []) {
    // The guarded update makes this idempotent if two cron runs overlap.
    const { data: flipped } = await admin.from("devices").update({ online: false }).eq("id", d.id).eq("online", true).select("id");
    if (!flipped?.length) continue;
    await admin.from("events").insert({ device_id: d.id, owner_id: d.owner_id, kind: "offline", message: "Device went offline" });
    await sendPush(d.ntfy_topic, {
      title: "Device offline",
      body: `${d.name} has not reported for ${Math.round(OFFLINE_AFTER_S / 60)} minutes. Local alarm keeps working.`,
      priority: 4,
      tags: ["warning"],
    });
  }
  return NextResponse.json({ ok: true, checked: stale?.length ?? 0 });
}

export const GET = handle;
export const POST = handle;

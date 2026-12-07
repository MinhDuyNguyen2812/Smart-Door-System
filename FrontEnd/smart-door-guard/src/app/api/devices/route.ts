import { NextResponse, type NextRequest } from "next/server";
import { generateDeviceKey } from "@/lib/keys";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getSupabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Pair a new device. Returns the secret key ONCE; only its hash is stored. */
export async function POST(req: NextRequest) {
  const supabase = await getSupabaseServer();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { name?: unknown } | null;
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (name.length < 1 || name.length > 60) return NextResponse.json({ error: "Name must be 1-60 characters" }, { status: 400 });

  const admin = getSupabaseAdmin();
  const { count } = await admin.from("devices").select("id", { count: "exact", head: true }).eq("owner_id", auth.user.id);
  if ((count ?? 0) >= 10) return NextResponse.json({ error: "Device limit reached (10)" }, { status: 400 });

  const { key, hash, prefix } = generateDeviceKey();
  const { data: device, error } = await admin
    .from("devices")
    .insert({ owner_id: auth.user.id, name, key_prefix: prefix })
    .select("id")
    .single();
  if (error || !device) return NextResponse.json({ error: "Could not create device" }, { status: 500 });

  const { error: secretError } = await admin.from("device_secrets").insert({ device_id: device.id, key_hash: hash });
  if (secretError) {
    await admin.from("devices").delete().eq("id", device.id);
    return NextResponse.json({ error: "Could not store key" }, { status: 500 });
  }
  return NextResponse.json({ id: device.id, key }, { status: 201 });
}

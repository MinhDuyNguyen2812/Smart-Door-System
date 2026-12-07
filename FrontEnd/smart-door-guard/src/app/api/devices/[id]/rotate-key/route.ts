import { NextResponse, type NextRequest } from "next/server";
import { generateDeviceKey } from "@/lib/keys";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getSupabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const supabase = await getSupabaseServer();
  // RLS: this only returns the row when the caller owns it.
  const { data: owned } = await supabase.from("devices").select("id").eq("id", id).maybeSingle();
  if (!owned) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { key, hash, prefix } = generateDeviceKey();
  const admin = getSupabaseAdmin();
  const { error } = await admin.from("device_secrets").update({ key_hash: hash, rotated_at: new Date().toISOString() }).eq("device_id", id);
  if (error) return NextResponse.json({ error: "Could not rotate key" }, { status: 500 });
  await admin.from("devices").update({ key_prefix: prefix }).eq("id", id);
  return NextResponse.json({ key });
}

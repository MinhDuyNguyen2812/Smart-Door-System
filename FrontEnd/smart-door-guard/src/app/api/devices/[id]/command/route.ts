import { NextResponse, type NextRequest } from "next/server";
import { commandText } from "@/lib/device-logic";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getSupabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Queue an arm/disarm command. The device picks it up in its next response (usually within 30 s). */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => null)) as { command?: unknown } | null;
  const command = body?.command;
  if (command !== "arm" && command !== "disarm") return NextResponse.json({ error: "Invalid command" }, { status: 400 });

  const supabase = await getSupabaseServer();
  const { data: owned } = await supabase.from("devices").select("id, owner_id").eq("id", id).maybeSingle();
  if (!owned) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const admin = getSupabaseAdmin();
  const at = new Date().toISOString();
  const { error } = await admin.from("devices").update({ pending_command: command, command_at: at }).eq("id", id);
  if (error) return NextResponse.json({ error: "Could not queue command" }, { status: 500 });
  await admin.from("events").insert({ device_id: id, owner_id: owned.owner_id, kind: "command", message: commandText(command) });
  return NextResponse.json({ ok: true, command, queuedAt: at });
}

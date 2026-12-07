import type { NextRequest } from "next/server";
import { DEMO_MODE } from "@/lib/env";
import { updateSession } from "@/lib/supabase/proxy";
import { NextResponse } from "next/server";

export async function proxy(request: NextRequest) {
  if (DEMO_MODE) return NextResponse.next();
  return updateSession(request);
}

export const config = {
  // Skip the device endpoint, cron, static assets and images.
  matcher: ["/((?!events|api/events|api/cron|api/health|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};

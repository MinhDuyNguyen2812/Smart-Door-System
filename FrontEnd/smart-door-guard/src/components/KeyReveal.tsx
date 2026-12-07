"use client";
import { Check, Copy, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Button } from "./ui/Button";

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false);
  return (
    <div>
      <p className="mb-1.5 text-xs font-medium text-muted">{label}</p>
      <div className="flex items-center gap-2 rounded-xl border border-line bg-bg/60 p-1.5 pl-3">
        <code className="min-w-0 flex-1 truncate font-mono text-[0.8rem]">{value}</code>
        <Button
          size="sm"
          variant="secondary"
          aria-label={`Copy ${label}`}
          onClick={async () => {
            setDone(await copy(value));
            setTimeout(() => setDone(false), 1800);
          }}
          icon={done ? <Check className="size-4 text-safe" /> : <Copy className="size-4" />}
        >
          {done ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}

/** Shows a device key exactly once, with the values the firmware needs. */
export function KeyReveal({ deviceKey }: { deviceKey: string }) {
  const origin = typeof window !== "undefined" ? window.location.origin : "https://your-app.vercel.app";
  return (
    <div className="space-y-4">
      <div className="flex gap-3 rounded-xl bg-armed-soft p-3.5 text-sm text-fg">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-armed" aria-hidden />
        <p>This key is shown only once. Copy it into your firmware&apos;s <code className="font-mono text-[0.8rem]">secrets.h</code> now. If you lose it, rotate the key in Settings.</p>
      </div>
      <CopyRow label="SERVER_URL" value={origin} />
      <CopyRow label="DEVICE_KEY" value={deviceKey} />
      <p className="text-xs leading-relaxed text-muted">
        Vercel serves HTTPS only, so the ESP32 must use <code className="font-mono">WiFiClientSecure</code> (see README, “Firmware HTTPS patch”).
      </p>
    </div>
  );
}

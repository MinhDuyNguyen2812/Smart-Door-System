"use client";
import { Lock, LockOpen, ShieldOff } from "lucide-react";
import { useState } from "react";
import { useGuard } from "@/hooks/useGuard";
import { useToast } from "@/hooks/useToast";
import { Button } from "./ui/Button";

export function ArmControl() {
  const { device, online, sendCommand, commandPending } = useGuard();
  const { toast } = useToast();
  const [sending, setSending] = useState(false);
  if (!device) return null;

  const wantsArm = device.state === "DISARMED";
  const label = commandPending ? (commandPending === "arm" ? "Arming…" : "Disarming…") : wantsArm ? "Arm system" : device.state === "ALARM" ? "Silence & disarm" : "Disarm";
  const Icon = wantsArm ? Lock : device.state === "ALARM" ? ShieldOff : LockOpen;

  async function onClick() {
    setSending(true);
    try {
      await sendCommand(wantsArm ? "arm" : "disarm");
      toast({ tone: "info", title: wantsArm ? "Arm command sent" : "Disarm command sent", detail: "The guard picks it up at its next check-in (usually within 30 seconds)." });
    } catch (e) {
      toast({ tone: "error", title: "Command not sent", detail: e instanceof Error ? e.message : "Please try again." });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-sm">
      <Button
        variant={device.state === "ALARM" ? "danger" : "primary"}
        size="lg"
        className="w-full"
        onClick={onClick}
        loading={sending || !!commandPending}
        icon={<Icon className="size-5" aria-hidden />}
        aria-live="polite"
      >
        {label}
      </Button>
      <div className="mt-3 h-5 text-center text-[0.8rem] text-muted">
        {commandPending ? (
          <span className="inline-flex items-center gap-2">
            <span className="relative h-1 w-24 overflow-hidden rounded-full bg-surface-2">
              <span className="skeleton absolute inset-0 !bg-st" />
            </span>
            Waiting for the guard to check in
          </span>
        ) : !online ? (
          "Guard is offline. A command will be delivered if it reconnects within 5 minutes."
        ) : (
          "You can also press the button on the device."
        )}
      </div>
    </div>
  );
}

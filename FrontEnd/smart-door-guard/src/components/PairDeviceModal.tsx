"use client";
import { useState, type FormEvent } from "react";
import { useGuard } from "@/hooks/useGuard";
import { KeyReveal } from "./KeyReveal";
import { Button } from "./ui/Button";
import { Field } from "./ui/Field";
import { Modal } from "./ui/Modal";

export function PairDeviceModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { pairDevice } = useGuard();
  const [name, setName] = useState("Front door");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [key, setKey] = useState<string | null>(null);

  function close() {
    onClose();
    setTimeout(() => {
      setKey(null);
      setError(null);
    }, 250);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await pairDevice(name.trim());
      setKey(res.key);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not pair the device");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={close} title={key ? "Device paired" : "Pair a new guard"}>
      {key ? (
        <div className="space-y-5">
          <KeyReveal deviceKey={key} />
          <Button variant="primary" className="w-full" onClick={close}>
            Done
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-5">
          <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required autoFocus error={error} hint="Where is this guard installed?" />
          <Button type="submit" variant="primary" className="w-full" loading={busy} disabled={name.trim().length === 0}>
            Create device
          </Button>
        </form>
      )}
    </Modal>
  );
}

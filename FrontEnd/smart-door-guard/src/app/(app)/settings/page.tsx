"use client";
import { BellRing, KeyRound, Plus, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { KeyReveal } from "@/components/KeyReveal";
import { PairDeviceModal } from "@/components/PairDeviceModal";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Field } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { useGuard } from "@/hooks/useGuard";
import { useToast } from "@/hooks/useToast";

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-surface p-5 sm:p-6">
      <h2 className="font-display text-xl font-semibold tracking-tight">{title}</h2>
      {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

export default function SettingsPage() {
  const g = useGuard();
  const { toast } = useToast();
  const d = g.device;

  const [name, setName] = useState("");
  const [topic, setTopic] = useState("");
  const [saving, setSaving] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [pairing, setPairing] = useState(false);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"rotate" | "clear" | "remove" | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setName(d?.name ?? "");
    setTopic(d?.ntfy_topic ?? "");
  }, [d?.id, d?.name, d?.ntfy_topic]);

  useEffect(() => {
    void g.api.userEmail().then(setEmail);
  }, [g.api]);

  if (g.loadState === "loading") {
    return (
      <div className="mx-auto max-w-2xl space-y-4" aria-busy="true">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-56 !rounded-3xl" />
        <Skeleton className="h-40 !rounded-3xl" />
      </div>
    );
  }
  if (g.loadState === "error") return <ErrorState message={g.error} onRetry={g.retry} />;

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!d) return;
    setSaving(true);
    try {
      await g.updateDevice(d.id, { name: name.trim(), ntfy_topic: topic.trim() === "" ? null : topic.trim() });
      toast({ tone: "success", title: "Settings saved" });
    } catch (err) {
      toast({ tone: "error", title: "Could not save", detail: errMsg(err) });
    } finally {
      setSaving(false);
    }
  }

  async function runConfirmed() {
    if (!d || !confirm) return;
    setBusy(true);
    try {
      if (confirm === "rotate") {
        setNewKey(await g.rotateKey(d.id));
      } else if (confirm === "clear") {
        await g.clearEvents(d.id);
        toast({ tone: "success", title: "Activity cleared" });
      } else {
        await g.removeDevice(d.id);
        toast({ tone: "success", title: "Device removed" });
      }
      setConfirm(null);
    } catch (err) {
      toast({ tone: "error", title: "Action failed", detail: errMsg(err) });
    } finally {
      setBusy(false);
    }
  }

  const confirmCopy = {
    rotate: { title: "Rotate device key?", text: "The current key stops working immediately. You will need to flash the new key into the guard.", cta: "Rotate key", danger: false },
    clear: { title: "Clear all activity?", text: "Every logged event for this device is deleted. This cannot be undone.", cta: "Clear activity", danger: true },
    remove: { title: "Remove this device?", text: "The device, its key and its history are deleted permanently. The guard keeps its local alarm but will stop reporting.", cta: "Remove device", danger: true },
  } as const;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <header className="mb-2">
        <p className="font-mono text-[0.7rem] uppercase tracking-[0.18em] text-muted">Preferences</p>
        <h1 className="font-display text-4xl font-semibold tracking-[-0.02em]">Settings</h1>
      </header>

      {!d ? (
        <EmptyState icon={Plus} title="No device yet" action={<Button variant="primary" onClick={() => setPairing(true)}>Pair a guard</Button>}>
          Pair a guard to configure notifications and manage its key.
        </EmptyState>
      ) : (
        <>
          <Section title="Device" description="Shown across the app and in notifications.">
            <form onSubmit={save} className="space-y-4">
              <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required />
              <Field
                label="Notification topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. door-guard-8f3k2x"
                pattern="[A-Za-z0-9_\-]{4,64}"
                title="4-64 letters, numbers, dash or underscore"
                hint={
                  <span className="inline-flex items-start gap-1.5">
                    <BellRing className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                    <span>Subscribe to this topic in the ntfy app on your phone. Pick something hard to guess: anyone who knows the topic can read it.</span>
                  </span>
                }
              />
              <Button type="submit" variant="primary" loading={saving}>
                Save changes
              </Button>
            </form>
          </Section>

          <Section title="Connection" description="The guard authenticates with a secret key. Only a hash is stored here.">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs text-muted">Current key</p>
                <code className="font-mono text-sm">{d.key_prefix}••••••••••••</code>
              </div>
              <Button icon={<KeyRound className="size-4" />} onClick={() => setConfirm("rotate")}>
                Rotate key
              </Button>
            </div>
          </Section>

          <Section title="Devices">
            <ul className="divide-y divide-line/70">
              {g.devices.map((x) => (
                <li key={x.id} className="flex items-center justify-between py-3">
                  <button onClick={() => g.selectDevice(x.id)} className="text-left">
                    <p className="font-medium">{x.name}</p>
                    <p className="text-xs text-muted">{x.id === d.id ? "Selected" : "Tap to select"}</p>
                  </button>
                </li>
              ))}
            </ul>
            <Button className="mt-3" icon={<Plus className="size-4" />} onClick={() => setPairing(true)}>
              Pair another guard
            </Button>
          </Section>
        </>
      )}

      <Section title="Appearance">
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted">Switch between light paper and dark slate.</p>
          <ThemeToggle />
        </div>
      </Section>

      <Section title="Account">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs text-muted">Signed in as</p>
            <p className="font-medium">{email ?? "…"}</p>
          </div>
          <Button onClick={() => void g.api.signOut().then(() => window.location.assign("/login"))}>Sign out</Button>
        </div>
      </Section>

      {d && (
        <Section title="Danger zone">
          <div className="flex flex-wrap gap-3">
            <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={() => setConfirm("clear")}>
              Clear activity
            </Button>
            <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={() => setConfirm("remove")}>
              Remove device
            </Button>
          </div>
        </Section>
      )}

      <Modal open={!!confirm} onClose={() => !busy && setConfirm(null)} title={confirm ? confirmCopy[confirm].title : ""}>
        {confirm && (
          <div className="space-y-5">
            <p className="text-sm leading-relaxed text-muted">{confirmCopy[confirm].text}</p>
            <div className="flex gap-3">
              <Button className="flex-1" onClick={() => setConfirm(null)} disabled={busy}>
                Cancel
              </Button>
              <Button className="flex-1" variant={confirmCopy[confirm].danger ? "danger" : "primary"} loading={busy} onClick={runConfirmed}>
                {confirmCopy[confirm].cta}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!newKey} onClose={() => setNewKey(null)} title="New device key">
        {newKey && (
          <div className="space-y-5">
            <KeyReveal deviceKey={newKey} />
            <Button variant="primary" className="w-full" onClick={() => setNewKey(null)}>
              Done
            </Button>
          </div>
        )}
      </Modal>

      <PairDeviceModal open={pairing} onClose={() => setPairing(false)} />
    </div>
  );
}

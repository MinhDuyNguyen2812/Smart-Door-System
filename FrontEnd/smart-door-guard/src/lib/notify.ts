import type { Notification } from "./device-logic";

/** Fire-and-forget push through ntfy. Never throws: a failed push must not break the device response. */
export async function sendPush(topic: string | null, n: Notification): Promise<void> {
  if (!topic) return;
  const server = (process.env.NTFY_SERVER || "https://ntfy.sh").replace(/\/$/, "");
  try {
    await fetch(`${server}/${encodeURIComponent(topic)}`, {
      method: "POST",
      headers: {
        Title: n.title,
        Priority: String(n.priority),
        Tags: n.tags.join(","),
      },
      body: n.body,
      signal: AbortSignal.timeout(5000),
    });
  } catch (err) {
    console.error("ntfy push failed", err);
  }
}

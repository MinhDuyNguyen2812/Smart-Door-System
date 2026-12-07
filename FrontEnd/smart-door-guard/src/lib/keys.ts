import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export function generateDeviceKey(): { key: string; hash: string; prefix: string } {
  const key = `sdg_${randomBytes(24).toString("base64url")}`;
  return { key, hash: hashKey(key), prefix: key.slice(0, 8) };
}

export const hashKey = (key: string): string => createHash("sha256").update(key).digest("hex");

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

import { describe, expect, it } from "vitest";
import { COMMAND_TTL_S, describeChange, isOnline, parsePayload, resolveCommand, signalQuality } from "../src/lib/device-logic";

const base = { type: "state", state: "ARMED", reason: "button", door: "closed", motion: false, light: 820, dark: false, rssi: -58, uptime: 123, age: 0 };

describe("parsePayload", () => {
  it("accepts the firmware body", () => {
    expect(parsePayload(base)).toMatchObject({ type: "state", state: "ARMED", door: "closed", light: 820 });
  });
  it("rejects junk", () => {
    expect(parsePayload(null)).toBeNull();
    expect(parsePayload({ ...base, state: "NOPE" })).toBeNull();
    expect(parsePayload({ ...base, type: "x" })).toBeNull();
    expect(parsePayload({ ...base, door: "ajar" })).toBeNull();
  });
  it("clamps ranges and keeps legacy 'open'", () => {
    const p = parsePayload({ ...base, light: 99999, rssi: 12, door: "open" });
    expect(p?.light).toBe(4095);
    expect(p?.rssi).toBe(0);
    expect(p?.door).toBe("opened");
  });
});

describe("resolveCommand", () => {
  const now = Date.now();
  const fresh = new Date(now - 5_000).toISOString();
  it("delivers until the state matches", () => {
    expect(resolveCommand({ pending_command: "arm", command_at: fresh }, "DISARMED", now)).toEqual({ command: "arm", clear: false });
    expect(resolveCommand({ pending_command: "arm", command_at: fresh }, "ARMED", now)).toEqual({ command: null, clear: true });
    expect(resolveCommand({ pending_command: "disarm", command_at: fresh }, "ALARM", now)).toEqual({ command: "disarm", clear: false });
  });
  it("drops expired commands", () => {
    const old = new Date(now - (COMMAND_TTL_S + 1) * 1000).toISOString();
    expect(resolveCommand({ pending_command: "arm", command_at: old }, "DISARMED", now)).toEqual({ command: null, clear: true });
  });
  it("does nothing with an empty queue", () => {
    expect(resolveCommand({ pending_command: null, command_at: null }, "ARMED", now)).toEqual({ command: null, clear: false });
  });
});

describe("describeChange", () => {
  const prev = { state: "DISARMED" as const, door: "closed" as const, online: true, last_seen: new Date().toISOString() };
  it("notifies on arm", () => {
    const r = describeChange(prev, parsePayload(base)!);
    expect(r.notify?.title).toBe("Armed");
    expect(r.log?.kind).toBe("state");
  });
  it("raises priority 5 on alarm", () => {
    const r = describeChange({ ...prev, state: "ARMED" }, parsePayload({ ...base, state: "ALARM", reason: "door", door: "opened" })!);
    expect(r.notify?.priority).toBe(5);
    expect(r.log?.kind).toBe("alarm");
  });
  it("stays quiet on a plain heartbeat", () => {
    const r = describeChange({ ...prev, state: "ARMED" }, parsePayload({ ...base, type: "heartbeat" })!);
    expect(r.notify).toBeNull();
    expect(r.log).toBeNull();
  });
  it("detects return from offline", () => {
    const r = describeChange({ ...prev, state: "ARMED", online: false }, parsePayload({ ...base, type: "heartbeat" })!);
    expect(r.cameBackOnline).toBe(true);
  });
});

describe("helpers", () => {
  it("isOnline respects the threshold", () => {
    const now = Date.now();
    expect(isOnline(new Date(now - 30_000).toISOString(), now)).toBe(true);
    expect(isOnline(new Date(now - 200_000).toISOString(), now)).toBe(false);
    expect(isOnline(null, now)).toBe(false);
  });
  it("signalQuality buckets", () => {
    expect(signalQuality(-50).bars).toBe(4);
    expect(signalQuality(-90).bars).toBe(1);
    expect(signalQuality(null).bars).toBe(0);
  });
});

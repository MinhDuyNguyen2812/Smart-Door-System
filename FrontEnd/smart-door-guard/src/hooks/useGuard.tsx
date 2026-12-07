"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createDemoApi } from "@/lib/api/demo";
import { createSupabaseApi } from "@/lib/api/supabase";
import { createUnavailableApi } from "@/lib/api/unavailable";
import type { DevicePatch, GuardApi, RealtimeStatus } from "@/lib/api/types";
import { COMMAND_TTL_S, isOnline } from "@/lib/device-logic";
import { DEMO_MODE } from "@/lib/env";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import type { Device, DeviceCommand, GuardEvent } from "@/lib/types";
import { useNow } from "./useNow";

const PAGE = 30;
const SELECTED_KEY = "sdg:selected-device";

type Load = "loading" | "ready" | "error";

interface GuardContextValue {
  api: GuardApi;
  loadState: Load;
  error: string | null;
  devices: Device[];
  device: Device | null;
  online: boolean;
  realtime: RealtimeStatus;
  now: number;
  selectDevice: (id: string) => void;
  retry: () => void;
  // events
  events: GuardEvent[];
  eventsLoad: Load;
  hasMoreEvents: boolean;
  loadMoreEvents: () => Promise<void>;
  // commands
  commandPending: DeviceCommand | null;
  commandSecondsLeft: number;
  sendCommand: (c: DeviceCommand) => Promise<void>;
  // mutations
  pairDevice: (name: string) => Promise<{ id: string; key: string }>;
  rotateKey: (id: string) => Promise<string>;
  updateDevice: (id: string, patch: DevicePatch) => Promise<void>;
  removeDevice: (id: string) => Promise<void>;
  clearEvents: (id: string) => Promise<void>;
}

const Ctx = createContext<GuardContextValue | null>(null);

const upsert = (list: Device[], d: Device): Device[] => (list.some((x) => x.id === d.id) ? list.map((x) => (x.id === d.id ? { ...x, ...d } : x)) : [...list, d]);

export function GuardProvider({ children }: { children: ReactNode }) {
  const api = useMemo<GuardApi>(() => {
    if (DEMO_MODE) return createDemoApi();
    try {
      return createSupabaseApi(getSupabaseBrowser());
    } catch (e) {
      return createUnavailableApi(e instanceof Error ? e.message : "Supabase is not configured.");
    }
  }, []);
  const now = useNow(5000);

  const [devices, setDevices] = useState<Device[]>([]);
  const [loadState, setLoadState] = useState<Load>("loading");
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [realtime, setRealtime] = useState<RealtimeStatus>("connecting");
  const [events, setEvents] = useState<GuardEvent[]>([]);
  const [eventsLoad, setEventsLoad] = useState<Load>("loading");
  const [hasMoreEvents, setHasMore] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const selectedRef = useRef<string | null>(null);

  const device = useMemo(() => devices.find((d) => d.id === selectedId) ?? devices[0] ?? null, [devices, selectedId]);
  selectedRef.current = device?.id ?? null;

  const fetchDevices = useCallback(async () => {
    try {
      const list = await api.listDevices();
      setDevices(list);
      setLoadState("ready");
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load your devices");
      setLoadState((s) => (s === "ready" ? s : "error"));
    }
  }, [api]);

  // Initial load + remembered selection
  useEffect(() => {
    try {
      setSelectedId(localStorage.getItem(SELECTED_KEY));
    } catch {
      /* storage unavailable */
    }
    setLoadState("loading");
    void fetchDevices();
  }, [fetchDevices, attempt]);

  // Realtime
  useEffect(() => {
    return api.subscribe({
      onStatus: setRealtime,
      onDevice: (d) => setDevices((l) => upsert(l, d)),
      onDeviceRemoved: (id) => setDevices((l) => l.filter((d) => d.id !== id)),
      onEvent: (e) => {
        if (e.device_id !== selectedRef.current) return;
        setEvents((l) => (l.some((x) => x.id === e.id) ? l : [e, ...l]));
      },
    });
  }, [api]);

  // Fallback polling while the realtime channel is down
  useEffect(() => {
    if (realtime === "live") return;
    const id = setInterval(() => void fetchDevices(), 15_000);
    return () => clearInterval(id);
  }, [realtime, fetchDevices]);

  // Events for the selected device
  const deviceId = device?.id ?? null;
  useEffect(() => {
    if (!deviceId) {
      setEvents([]);
      setEventsLoad(loadState === "loading" ? "loading" : "ready");
      return;
    }
    let cancelled = false;
    setEventsLoad("loading");
    api
      .listEvents(deviceId, { limit: PAGE })
      .then((rows) => {
        if (cancelled) return;
        setEvents(rows);
        setHasMore(rows.length === PAGE);
        setEventsLoad("ready");
      })
      .catch(() => !cancelled && setEventsLoad("error"));
    return () => {
      cancelled = true;
    };
  }, [api, deviceId, loadState]);

  const loadMoreEvents = useCallback(async () => {
    if (!deviceId || events.length === 0) return;
    const rows = await api.listEvents(deviceId, { limit: PAGE, before: events[events.length - 1].created_at });
    setEvents((l) => [...l, ...rows.filter((r) => !l.some((x) => x.id === r.id))]);
    setHasMore(rows.length === PAGE);
  }, [api, deviceId, events]);

  const selectDevice = useCallback((id: string) => {
    setSelectedId(id);
    try {
      localStorage.setItem(SELECTED_KEY, id);
    } catch {
      /* ignore */
    }
  }, []);

  // Pending remote command (visible countdown)
  const pendingAge = device?.command_at ? (now - new Date(device.command_at).getTime()) / 1000 : Infinity;
  const commandPending = device?.pending_command && pendingAge < COMMAND_TTL_S ? device.pending_command : null;
  const commandSecondsLeft = commandPending ? Math.max(0, Math.round(COMMAND_TTL_S - pendingAge)) : 0;

  const sendCommand = useCallback(
    async (c: DeviceCommand) => {
      if (!deviceId) return;
      await api.sendCommand(deviceId, c);
      // Reflect immediately; realtime will confirm.
      setDevices((l) => l.map((d) => (d.id === deviceId ? { ...d, pending_command: c, command_at: new Date().toISOString() } : d)));
    },
    [api, deviceId],
  );

  const pairDevice = useCallback(
    async (name: string) => {
      const res = await api.pairDevice(name);
      await fetchDevices();
      selectDevice(res.id);
      return res;
    },
    [api, fetchDevices, selectDevice],
  );

  const updateDevice = useCallback(
    async (id: string, patch: DevicePatch) => {
      await api.updateDevice(id, patch);
      setDevices((l) => l.map((d) => (d.id === id ? { ...d, ...patch } : d)));
    },
    [api],
  );

  const removeDevice = useCallback(
    async (id: string) => {
      await api.removeDevice(id);
      setDevices((l) => l.filter((d) => d.id !== id));
    },
    [api],
  );

  const clearEvents = useCallback(
    async (id: string) => {
      await api.clearEvents(id);
      if (id === selectedRef.current) {
        setEvents([]);
        setHasMore(false);
      }
    },
    [api],
  );

  const value: GuardContextValue = {
    api,
    loadState,
    error,
    devices,
    device,
    online: device ? device.online && isOnline(device.last_seen, now) : false,
    realtime,
    now,
    selectDevice,
    retry: () => setAttempt((n) => n + 1),
    events,
    eventsLoad,
    hasMoreEvents,
    loadMoreEvents,
    commandPending,
    commandSecondsLeft,
    sendCommand,
    pairDevice,
    rotateKey: api.rotateKey,
    updateDevice,
    removeDevice,
    clearEvents,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useGuard(): GuardContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useGuard must be used inside <GuardProvider>");
  return v;
}

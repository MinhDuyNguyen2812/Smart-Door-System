import { ApiError, type GuardApi } from "./types";

/** Used when Supabase env vars are missing: every call fails with a readable message instead of crashing the page. */
export function createUnavailableApi(message: string): GuardApi {
  const fail = async (): Promise<never> => {
    throw new ApiError(message);
  };
  return {
    listDevices: fail,
    listEvents: fail,
    subscribe: (h) => {
      h.onStatus("offline");
      return () => undefined;
    },
    sendCommand: fail,
    pairDevice: fail,
    rotateKey: fail,
    updateDevice: fail,
    removeDevice: fail,
    clearEvents: fail,
    signOut: fail,
    userEmail: async () => null,
  };
}

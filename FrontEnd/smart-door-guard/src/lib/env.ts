/** Read an env var or fail loudly (server side). */
export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable: ${name}`);
  return v;
}

export const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === "true";

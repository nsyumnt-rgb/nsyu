import { sequelize } from "../models";

/**
 * Liveness (/health) must answer fast and never wait on the database, so
 * Render's health check and the keep-awake ping stay cheap. It reports the
 * database state from the last real check, refreshed in the background at
 * most every 30 s. Readiness (/ready) always checks the database itself.
 */
const DB_CHECK_TTL_MS = 30_000;
const DB_CHECK_TIMEOUT_MS = 5_000;

let lastDb: { ok: boolean; at: number; ms: number } | null = null;
let inFlight: Promise<boolean> | null = null;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      }
    );
  });
}

export function checkDatabase(): Promise<boolean> {
  if (inFlight) return inFlight;
  const started = Date.now();
  inFlight = withTimeout(sequelize.authenticate(), DB_CHECK_TIMEOUT_MS)
    .then(() => true)
    .catch((err: any) => {
      console.error("Database check failed:", err?.message || err);
      return false;
    })
    .then((ok) => {
      lastDb = { ok, at: Date.now(), ms: Date.now() - started };
      inFlight = null;
      return ok;
    });
  return inFlight;
}

const mb = (n: number) => Math.round((n / 1024 / 1024) * 10) / 10;

/** Fast answer for /health: process is up; database state from the cache. */
export async function liveness() {
  if (!lastDb) {
    await checkDatabase(); // first call after boot: one real check
  } else if (Date.now() - lastDb.at > DB_CHECK_TTL_MS) {
    void checkDatabase(); // refresh in the background, answer now
  }
  const mem = process.memoryUsage();
  return {
    success: true,
    message: "NSYU Business API is running",
    // kept for the web Settings page and the mobile app, which show it
    status: lastDb?.ok ? "connected" : "disconnected",
    uptimeSeconds: Math.round(process.uptime()),
    dbCheckedAt: lastDb ? new Date(lastDb.at).toISOString() : null,
    memoryMb: { rss: mb(mem.rss), heapUsed: mb(mem.heapUsed) },
  };
}

/** /ready: checks the database now; 503 when it cannot be reached. */
export async function readiness() {
  const ok = await checkDatabase();
  return {
    ok,
    body: {
      success: ok,
      ready: ok,
      status: ok ? "connected" : "disconnected",
      database: { ok, latencyMs: lastDb?.ms ?? null },
      message: ok ? "Ready" : "Database service unavailable",
    },
  };
}

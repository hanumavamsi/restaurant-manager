// Simple in-memory sliding-window rate limiter. Good enough for a single
// process / single restaurant MVP (§14 build order doesn't call for Redis).
// Resets on server restart — acceptable for v1.

type Bucket = { timestamps: number[] };

const buckets = new Map<string, Bucket>();

export function checkRateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const bucket = buckets.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => now - t < windowMs);

  if (bucket.timestamps.length >= max) {
    buckets.set(key, bucket);
    return false; // rate limited
  }

  bucket.timestamps.push(now);
  buckets.set(key, bucket);
  return true;
}

export function getClientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "unknown";
}

/** Clears all rate-limit state. Dev/testing convenience only. */
export function resetAllRateLimits() {
  buckets.clear();
}

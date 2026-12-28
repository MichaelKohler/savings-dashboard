interface RateLimitOptions {
  limit: number;
  windowMs: number;
  maxKeys?: number;
}

/**
 * Creates an in-memory fixed window rate limiter. The returned function counts
 * an attempt and returns whether it is allowed. Counts are per process and are
 * reset on restart.
 */
export function createRateLimiter({
  limit,
  windowMs,
  maxKeys = 1000,
}: RateLimitOptions) {
  const windows = new Map<string, { count: number; resetAt: number }>();

  return (key: string): boolean => {
    const now = Date.now();
    const current = windows.get(key);

    if (current && current.resetAt > now) {
      if (current.count >= limit) return false;
      current.count += 1;
      return true;
    }

    for (const [otherKey, { resetAt }] of windows) {
      if (resetAt <= now) windows.delete(otherKey);
    }
    if (windows.size >= maxKeys) return false;

    windows.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  };
}

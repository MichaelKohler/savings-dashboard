// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createRateLimiter } from "./rateLimit.server";

describe("createRateLimiter", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("rejects attempts over the limit", () => {
    const isAllowed = createRateLimiter({ limit: 2, windowMs: 1000 });

    expect(isAllowed("a")).toBe(true);
    expect(isAllowed("a")).toBe(true);
    expect(isAllowed("a")).toBe(false);
  });

  it("counts keys separately", () => {
    const isAllowed = createRateLimiter({ limit: 1, windowMs: 1000 });

    expect(isAllowed("a")).toBe(true);
    expect(isAllowed("a")).toBe(false);
    expect(isAllowed("b")).toBe(true);
  });

  it("allows attempts again once the window has passed", () => {
    const isAllowed = createRateLimiter({ limit: 1, windowMs: 1000 });
    isAllowed("a");

    vi.advanceTimersByTime(999);
    expect(isAllowed("a")).toBe(false);

    vi.advanceTimersByTime(1);
    expect(isAllowed("a")).toBe(true);
  });

  it("rejects new keys at capacity until old windows expire", () => {
    const isAllowed = createRateLimiter({
      limit: 2,
      windowMs: 1000,
      maxKeys: 1,
    });

    expect(isAllowed("a")).toBe(true);
    expect(isAllowed("b")).toBe(false);
    expect(isAllowed("a")).toBe(true);

    vi.advanceTimersByTime(1000);
    expect(isAllowed("b")).toBe(true);
  });
});

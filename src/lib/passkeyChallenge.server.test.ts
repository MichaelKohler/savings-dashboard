import { createContext } from "astro/middleware";
import { vi, beforeEach, afterEach } from "vitest";

import { mockPrisma } from "../test-setup";
import {
  consumePasskeyChallenge,
  setPasskeyChallenge,
} from "./passkeyChallenge.server";

interface Row {
  challenge: string;
  purpose: string;
  userId: string | null;
  expiresAt: Date;
}

interface Where {
  challenge?: string;
  purpose?: string;
  userId?: string | null;
  expiresAt: { gt?: Date; lte?: Date };
}

const createCookies = () =>
  createContext({
    request: new Request("http://localhost"),
    defaultLocale: "en",
    locals: { user: null },
  }).cookies;

const registration = { purpose: "registration", userId: "user-1" } as const;

describe("passkey challenges", () => {
  let rows: Row[];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    rows = [];
    mockPrisma.passkeyChallenge.create.mockImplementation(
      async ({ data }: { data: Row }) => {
        rows.push(data);
        return data;
      }
    );
    mockPrisma.passkeyChallenge.deleteMany.mockImplementation(
      async ({ where }: { where: Where }) => {
        const matches = (row: Row) =>
          (where.challenge === undefined ||
            row.challenge === where.challenge) &&
          (where.purpose === undefined || row.purpose === where.purpose) &&
          (where.userId === undefined || row.userId === where.userId) &&
          (!where.expiresAt.gt || row.expiresAt > where.expiresAt.gt) &&
          (!where.expiresAt.lte || row.expiresAt <= where.expiresAt.lte);
        const count = rows.filter(matches).length;
        rows = rows.filter((row) => !matches(row));
        return { count };
      }
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("uses a separate short-lived httpOnly cookie", async () => {
    const cookies = createCookies();
    const setCookie = vi.spyOn(cookies, "set");

    await setPasskeyChallenge(cookies, { ...registration, challenge: "abc" });

    expect(setCookie).toHaveBeenCalledExactlyOnceWith(
      "__passkey_challenge",
      "abc",
      expect.objectContaining({
        httpOnly: true,
        path: "/",
        sameSite: "lax",
        maxAge: 300,
      })
    );
  });

  it("returns the challenge once and rejects a replayed cookie", async () => {
    const cookies = createCookies();
    await setPasskeyChallenge(cookies, { ...registration, challenge: "abc" });

    await expect(consumePasskeyChallenge(cookies, registration)).resolves.toBe(
      "abc"
    );
    expect(cookies.has("__passkey_challenge")).toBe(false);

    cookies.set("__passkey_challenge", "abc");
    await expect(
      consumePasskeyChallenge(cookies, registration)
    ).resolves.toBeNull();
  });

  it("works without a user for authentication", async () => {
    const cookies = createCookies();
    const authentication = { purpose: "authentication" } as const;
    await setPasskeyChallenge(cookies, { ...authentication, challenge: "abc" });

    await expect(
      consumePasskeyChallenge(cookies, authentication)
    ).resolves.toBe("abc");
  });

  it.each([
    ["another purpose", { purpose: "authentication" } as const],
    ["another user", { purpose: "registration", userId: "user-2" } as const],
    ["no user", { purpose: "registration" } as const],
  ])("rejects a challenge for %s", async (_label, binding) => {
    const cookies = createCookies();
    await setPasskeyChallenge(cookies, { ...registration, challenge: "abc" });

    await expect(consumePasskeyChallenge(cookies, binding)).resolves.toBeNull();
  });

  it("rejects a challenge after five minutes", async () => {
    const cookies = createCookies();
    await setPasskeyChallenge(cookies, { ...registration, challenge: "abc" });

    vi.advanceTimersByTime(1000 * 60 * 5);

    await expect(
      consumePasskeyChallenge(cookies, registration)
    ).resolves.toBeNull();
  });

  it("removes expired challenges when storing a new one", async () => {
    const cookies = createCookies();
    await setPasskeyChallenge(cookies, { ...registration, challenge: "old" });
    vi.advanceTimersByTime(1000 * 60 * 6);

    await setPasskeyChallenge(cookies, { ...registration, challenge: "new" });

    expect(rows.map((row) => row.challenge)).toEqual(["new"]);
  });

  it("returns null without a cookie", async () => {
    const cookies = createCookies();

    await expect(
      consumePasskeyChallenge(cookies, registration)
    ).resolves.toBeNull();
    expect(mockPrisma.passkeyChallenge.deleteMany).not.toHaveBeenCalled();
  });
});

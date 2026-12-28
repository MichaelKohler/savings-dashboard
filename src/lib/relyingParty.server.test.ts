import { vi, afterEach } from "vitest";

import { getRelyingPartyConfig } from "./relyingParty.server";

describe("getRelyingPartyConfig", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns the configured relying party", () => {
    vi.stubEnv("RP_ID", "example.com");
    vi.stubEnv("RP_ORIGIN", "https://example.com");

    expect(getRelyingPartyConfig()).toEqual({
      rpName: "Savings Dashboard",
      rpID: "example.com",
      origin: "https://example.com",
    });
  });

  it.each(["RP_ID", "RP_ORIGIN"])("fails clearly without %s", (name) => {
    vi.stubEnv("RP_ID", "example.com");
    vi.stubEnv("RP_ORIGIN", "https://example.com");
    vi.stubEnv(name, "");

    expect(() => getRelyingPartyConfig()).toThrow(
      "set the RP_ID and RP_ORIGIN environment variables"
    );
  });
});

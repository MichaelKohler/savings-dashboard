// @vitest-environment node
import { vi, beforeEach, afterEach } from "vitest";

import { getActionDefinition } from "~/__mocks__/astro-actions";
import * as challenges from "~/lib/passkeyChallenge.server";
import * as session from "~/lib/session.server";
import * as passkeys from "~/models/passkey.server";
import * as users from "~/models/user.server";
import {
  deletePasskeyAction,
  finishPasskeyLoginAction,
  finishPasskeyRegistrationAction,
  startPasskeyLoginAction,
  startPasskeyRegistrationAction,
} from "./passkeys";

const cookies = {};
const user = {
  id: "user-1",
  email: "test@example.com",
  createdAt: new Date(),
  updatedAt: new Date(),
};
const registrationOptions = {
  challenge: "abc",
  rp: { name: "Savings Dashboard" },
  user: { id: "dXNlci0x", name: user.email, displayName: "" },
  pubKeyCredParams: [],
};
const passkey = {
  id: "passkey-1",
  name: "Laptop",
  transports: [],
  createdAt: new Date(),
  lastUsedAt: null,
};
const loggedIn = { cookies, locals: { user } };
const loggedOut = { cookies, locals: { user: null } };

const credential = {
  id: "Y3JlZA",
  rawId: "Y3JlZA",
  type: "public-key",
  clientExtensionResults: {},
};
const registration = {
  ...credential,
  response: { clientDataJSON: "YQ", attestationObject: "Yg" },
};
const authentication = {
  ...credential,
  response: { clientDataJSON: "YQ", authenticatorData: "Yg", signature: "Yw" },
};

const run = (action: object, input: unknown, context: unknown = loggedIn) =>
  getActionDefinition(action).handler(input, context);

describe("passkey actions", () => {
  beforeEach(() => {
    vi.stubEnv("RP_ID", "localhost");
    vi.stubEnv("RP_ORIGIN", "http://localhost:4321");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(users, "verifyLogin").mockResolvedValue(user);
    vi.spyOn(challenges, "setPasskeyChallenge").mockResolvedValue();
    vi.spyOn(challenges, "consumePasskeyChallenge").mockResolvedValue("abc");
    vi.spyOn(session, "createUserSession").mockImplementation(
      async ({ redirectTo }) => redirectTo
    );
    vi.spyOn(passkeys, "generatePasskeyRegistrationOptions").mockResolvedValue(
      registrationOptions
    );
    vi.spyOn(
      passkeys,
      "generatePasskeyAuthenticationOptions"
    ).mockResolvedValue({ challenge: "abc" });
    vi.spyOn(passkeys, "verifyPasskeyRegistration").mockResolvedValue(passkey);
    vi.spyOn(passkeys, "verifyPasskeyAuthentication").mockResolvedValue({
      userId: "user-1",
    });
    vi.spyOn(passkeys, "deletePasskey").mockResolvedValue({ count: 1 });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it.each([
    [
      "startPasskeyRegistration",
      startPasskeyRegistrationAction,
      { password: "x" },
    ],
    [
      "finishPasskeyRegistration",
      finishPasskeyRegistrationAction,
      { name: "Laptop", response: registration },
    ],
    ["deletePasskey", deletePasskeyAction, { passkeyId: "p", password: "x" }],
  ])("%s requires a logged-in user", async (_name, action, input) => {
    await expect(run(action, input, loggedOut)).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    expect(users.verifyLogin).not.toHaveBeenCalled();
    expect(challenges.consumePasskeyChallenge).not.toHaveBeenCalled();
  });

  it.each([
    ["startPasskeyRegistration", startPasskeyRegistrationAction],
    ["deletePasskey", deletePasskeyAction],
  ])("%s rejects a wrong password", async (_name, action) => {
    vi.mocked(users.verifyLogin).mockResolvedValue(null);

    await expect(
      run(action, { passkeyId: "p", password: "wrong" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(users.verifyLogin).toHaveBeenCalledWith(user.email, "wrong");
    expect(challenges.setPasskeyChallenge).not.toHaveBeenCalled();
    expect(passkeys.deletePasskey).not.toHaveBeenCalled();
  });

  it.each([
    [
      "startPasskeyRegistration",
      startPasskeyRegistrationAction,
      { password: "x" },
    ],
    ["startPasskeyLogin", startPasskeyLoginAction, undefined],
    [
      "finishPasskeyLogin",
      finishPasskeyLoginAction,
      { response: authentication },
    ],
  ])("%s reports a missing configuration", async (_name, action, input) => {
    vi.stubEnv("RP_ID", "");

    await expect(run(action, input)).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
      message: "Passkeys are not configured on this server",
    });
  });

  it("does not expose database errors of the password check", async () => {
    vi.mocked(users.verifyLogin).mockRejectedValue(new Error("db internals"));

    await expect(
      run(deletePasskeyAction, { passkeyId: "p", password: "x" })
    ).rejects.toMatchObject({ message: "Failed to check the password" });
    expect(passkeys.deletePasskey).not.toHaveBeenCalled();
  });

  describe("registration", () => {
    const input = { name: "Laptop", response: registration };

    it("stores a challenge bound to the user", async () => {
      await expect(
        run(startPasskeyRegistrationAction, { password: "x" })
      ).resolves.toEqual({ options: registrationOptions });
      expect(challenges.setPasskeyChallenge).toHaveBeenCalledWith(cookies, {
        purpose: "registration",
        userId: "user-1",
        challenge: "abc",
      });
    });

    it("verifies against the user's challenge", async () => {
      await expect(
        run(finishPasskeyRegistrationAction, input)
      ).resolves.toEqual({ success: true });
      expect(challenges.consumePasskeyChallenge).toHaveBeenCalledWith(cookies, {
        purpose: "registration",
        userId: "user-1",
      });
      expect(passkeys.verifyPasskeyRegistration).toHaveBeenCalledWith({
        userId: "user-1",
        name: "Laptop",
        response: registration,
        expectedChallenge: "abc",
      });
    });

    it("does not verify without a pending challenge", async () => {
      vi.mocked(challenges.consumePasskeyChallenge).mockResolvedValue(null);

      await expect(
        run(finishPasskeyRegistrationAction, input)
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(passkeys.verifyPasskeyRegistration).not.toHaveBeenCalled();
    });

    it("rejects an invalid response", async () => {
      vi.mocked(passkeys.verifyPasskeyRegistration).mockResolvedValue(null);

      await expect(
        run(finishPasskeyRegistrationAction, input)
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });

    it.each([
      ["CONFLICT", "P2002"],
      ["INTERNAL_SERVER_ERROR", "P1001"],
    ])("reports %s for a database error", async (code, prismaCode) => {
      vi.mocked(passkeys.verifyPasskeyRegistration).mockRejectedValue(
        Object.assign(new Error("database"), { code: prismaCode })
      );

      await expect(
        run(finishPasskeyRegistrationAction, input)
      ).rejects.toMatchObject({ code });
    });

    it("trims the name and validates its length and the response", () => {
      const { input: schema } = getActionDefinition(
        finishPasskeyRegistrationAction
      );
      const parse = (name: string, response: unknown = registration) =>
        schema.safeParse({ name, response });

      expect(parse("  Laptop ").data).toMatchObject({ name: "Laptop" });
      expect(parse("a".repeat(64)).success).toBe(true);
      expect(parse("a".repeat(65)).success).toBe(false);
      expect(parse("   ").success).toBe(false);
      expect(parse("Laptop", authentication).success).toBe(false);
    });
  });

  describe("deletePasskey", () => {
    const input = { passkeyId: "passkey-1", password: "x" };

    it("removes the user's passkey", async () => {
      await expect(run(deletePasskeyAction, input)).resolves.toEqual({
        success: true,
      });
      expect(passkeys.deletePasskey).toHaveBeenCalledWith({
        id: "passkey-1",
        userId: "user-1",
      });
    });

    it("reports an unknown passkey", async () => {
      vi.mocked(passkeys.deletePasskey).mockResolvedValue({ count: 0 });

      await expect(run(deletePasskeyAction, input)).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
    });
  });

  describe("login", () => {
    const finish = (input = {}) =>
      run(
        finishPasskeyLoginAction,
        { response: authentication, ...input },
        loggedOut
      );

    it("issues options without a user", async () => {
      await run(startPasskeyLoginAction, undefined, loggedOut);

      expect(challenges.setPasskeyChallenge).toHaveBeenCalledWith(cookies, {
        purpose: "authentication",
        challenge: "abc",
      });
    });

    it("limits how often a client can start a login", async () => {
      const start = (clientAddress: string) =>
        run(startPasskeyLoginAction, undefined, {
          ...loggedOut,
          clientAddress,
        });

      for (let attempt = 0; attempt < 20; attempt++) {
        await start("192.0.2.1");
      }
      vi.mocked(challenges.setPasskeyChallenge).mockClear();

      await expect(start("192.0.2.1")).rejects.toMatchObject({
        code: "TOO_MANY_REQUESTS",
      });
      expect(challenges.setPasskeyChallenge).not.toHaveBeenCalled();
      await expect(start("192.0.2.2")).resolves.toBeDefined();
    });

    it.each([true, false])(
      "creates a session with remember %s",
      async (remember) => {
        await expect(
          finish({ remember, redirectTo: "/accounts" })
        ).resolves.toEqual({ success: true, redirect: "/accounts" });
        expect(session.createUserSession).toHaveBeenCalledWith({
          cookies,
          userId: "user-1",
          remember,
          redirectTo: "/accounts",
        });
      }
    );

    it.each([undefined, "//evil.example", "https://evil.example"])(
      "redirects to the charts for %s",
      async (redirectTo) => {
        await expect(finish({ redirectTo })).resolves.toMatchObject({
          redirect: "/charts",
        });
      }
    );

    it.each([
      [
        "a missing challenge",
        () =>
          vi.mocked(challenges.consumePasskeyChallenge).mockResolvedValue(null),
      ],
      [
        "an invalid passkey",
        () =>
          vi
            .mocked(passkeys.verifyPasskeyAuthentication)
            .mockResolvedValue(null),
      ],
    ])("fails generically for %s", async (_label, arrange) => {
      arrange();

      await expect(finish()).rejects.toMatchObject({
        code: "UNAUTHORIZED",
        message: "Passkey sign-in failed",
      });
      expect(session.createUserSession).not.toHaveBeenCalled();
    });

    it("validates the response shape", () => {
      const { input: schema } = getActionDefinition(finishPasskeyLoginAction);
      const response = {
        ...authentication,
        response: { ...authentication.response, userHandle: null },
      };

      expect(schema.safeParse({ response }).success).toBe(true);
      expect(schema.safeParse({ response: registration }).success).toBe(false);
    });
  });
});

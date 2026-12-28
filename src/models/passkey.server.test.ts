// @vitest-environment node
import { createHash, generateKeyPairSync, sign } from "node:crypto";

import { isoCBOR } from "@simplewebauthn/server/helpers";
import { vi, beforeEach, afterEach } from "vitest";

import { mockPrisma } from "../test-setup";
import {
  createPasskey,
  deletePasskey,
  generatePasskeyAuthenticationOptions,
  generatePasskeyRegistrationOptions,
  listPasskeys,
  verifyPasskeyAuthentication,
  verifyPasskeyRegistration,
} from "./passkey.server";

const RP_ID = "localhost";
const ORIGIN = "http://localhost:4321";
const CHALLENGE = "dGVzdC1jaGFsbGVuZ2U";
const CREDENTIAL_ID = Buffer.from("credential-1").toString("base64url");

const USER_PRESENT = 0x01;
const USER_VERIFIED = 0x04;
const HAS_CREDENTIAL_DATA = 0x40;

const { privateKey, publicKey } = generateKeyPairSync("ec", {
  namedCurve: "P-256",
});
const jwk = publicKey.export({ format: "jwk" });
const cosePublicKey = isoCBOR.encode(
  new Map<number, number | Uint8Array>([
    [1, 2],
    [3, -7],
    [-1, 1],
    [-2, new Uint8Array(Buffer.from(jwk.x!, "base64url"))],
    [-3, new Uint8Array(Buffer.from(jwk.y!, "base64url"))],
  ])
);

const sha256 = (data: string | Buffer) =>
  createHash("sha256").update(data).digest();

const clientData = (type: string, origin = ORIGIN) =>
  Buffer.from(JSON.stringify({ type, challenge: CHALLENGE, origin }));

const authenticatorData = (flags: number, counter: number) => {
  const counterBytes = Buffer.alloc(4);
  counterBytes.writeUInt32BE(counter);
  return Buffer.concat([sha256(RP_ID), Buffer.from([flags]), counterBytes]);
};

const registrationResponse = ({
  flags = USER_PRESENT | USER_VERIFIED,
  origin = ORIGIN,
} = {}) => {
  const credentialId = Buffer.from(CREDENTIAL_ID, "base64url");
  const authData = Buffer.concat([
    authenticatorData(flags | HAS_CREDENTIAL_DATA, 0),
    Buffer.alloc(16),
    Buffer.from([0, credentialId.length]),
    credentialId,
    cosePublicKey,
  ]);
  const attestationObject = isoCBOR.encode(
    new Map<string, string | Uint8Array | Map<string, never>>([
      ["fmt", "none"],
      ["attStmt", new Map<string, never>()],
      ["authData", new Uint8Array(authData)],
    ])
  );

  return {
    id: CREDENTIAL_ID,
    rawId: CREDENTIAL_ID,
    type: "public-key" as const,
    clientExtensionResults: {},
    response: {
      clientDataJSON: clientData("webauthn.create", origin).toString(
        "base64url"
      ),
      attestationObject: Buffer.from(attestationObject).toString("base64url"),
      transports: ["internal" as const],
    },
  };
};

const authenticationResponse = ({
  flags = USER_PRESENT | USER_VERIFIED,
  counter = 5,
} = {}) => {
  const data = authenticatorData(flags, counter);
  const client = clientData("webauthn.get");

  return {
    id: CREDENTIAL_ID,
    rawId: CREDENTIAL_ID,
    type: "public-key" as const,
    clientExtensionResults: {},
    response: {
      authenticatorData: data.toString("base64url"),
      clientDataJSON: client.toString("base64url"),
      signature: sign(
        "sha256",
        Buffer.concat([data, sha256(client)]),
        privateKey
      ).toString("base64url"),
    },
  };
};

const storedPasskey = {
  id: "passkey-1",
  userId: "user-1",
  credentialId: CREDENTIAL_ID,
  publicKey: cosePublicKey,
  counter: BigInt(1),
  transports: ["internal"],
  name: "Laptop",
  createdAt: new Date(),
  lastUsedAt: null,
};

const summarySelect = {
  id: true,
  name: true,
  transports: true,
  createdAt: true,
  lastUsedAt: true,
};

describe("passkey models", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("RP_ID", RP_ID);
    vi.stubEnv("RP_ORIGIN", ORIGIN);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe("listPasskeys", () => {
    it("lists the user's passkeys without the public key", async () => {
      mockPrisma.passkey.findMany.mockResolvedValue([]);

      await listPasskeys("user-1");

      expect(mockPrisma.passkey.findMany).toHaveBeenCalledWith({
        where: { userId: "user-1" },
        select: summarySelect,
        orderBy: { createdAt: "desc" },
      });
    });
  });

  describe("createPasskey", () => {
    it("stores the counter as a BigInt", async () => {
      const { id: _id, createdAt, lastUsedAt, ...data } = storedPasskey;

      await createPasskey({ ...data, counter: 3 });

      expect(mockPrisma.passkey.create).toHaveBeenCalledWith({
        data: { ...data, counter: BigInt(3) },
        select: summarySelect,
      });
    });
  });

  describe("deletePasskey", () => {
    it("only deletes a passkey of the given user", async () => {
      await deletePasskey({ id: "passkey-1", userId: "user-1" });

      expect(mockPrisma.passkey.deleteMany).toHaveBeenCalledWith({
        where: { id: "passkey-1", userId: "user-1" },
      });
    });
  });

  describe("generatePasskeyRegistrationOptions", () => {
    it("requires a verified, discoverable and new credential", async () => {
      mockPrisma.passkey.findMany.mockResolvedValue([storedPasskey]);

      const options = await generatePasskeyRegistrationOptions({
        userId: "user-1",
        userName: "test@example.com",
      });

      expect(options.rp).toEqual({ id: RP_ID, name: "Savings Dashboard" });
      expect(options.user.id).toBe(Buffer.from("user-1").toString("base64url"));
      expect(options.authenticatorSelection).toMatchObject({
        residentKey: "required",
        userVerification: "required",
      });
      expect(options.excludeCredentials).toEqual([
        { id: CREDENTIAL_ID, type: "public-key", transports: ["internal"] },
      ]);
    });

    it("only offers widely supported algorithms, preferring ES256", async () => {
      mockPrisma.passkey.findMany.mockResolvedValue([]);

      const options = await generatePasskeyRegistrationOptions({
        userId: "user-1",
        userName: "test@example.com",
      });

      expect(options.pubKeyCredParams.map(({ alg }) => alg)).toEqual([
        -7, -8, -257,
      ]);
    });

    it("fails without a relying party configuration", async () => {
      vi.stubEnv("RP_ID", "");

      await expect(
        generatePasskeyRegistrationOptions({
          userId: "user-1",
          userName: "test@example.com",
        })
      ).rejects.toThrow("Passkeys are not configured");
    });
  });

  describe("verifyPasskeyRegistration", () => {
    const registration = {
      userId: "user-1",
      name: "Laptop",
      expectedChallenge: CHALLENGE,
    };

    it("stores a valid passkey", async () => {
      mockPrisma.passkey.create.mockResolvedValue(storedPasskey);

      const result = await verifyPasskeyRegistration({
        ...registration,
        response: registrationResponse(),
      });

      expect(result).toEqual(storedPasskey);
      expect(mockPrisma.passkey.create).toHaveBeenCalledWith({
        data: {
          userId: "user-1",
          name: "Laptop",
          credentialId: CREDENTIAL_ID,
          publicKey: new Uint8Array(cosePublicKey),
          counter: BigInt(0),
          transports: ["internal"],
        },
        select: summarySelect,
      });
    });

    it.each([
      ["without user verification", { flags: USER_PRESENT }],
      ["from another origin", { origin: "http://evil.example" }],
    ])("rejects a response %s", async (_label, overrides) => {
      const result = await verifyPasskeyRegistration({
        ...registration,
        response: registrationResponse(overrides),
      });

      expect(result).toBeNull();
      expect(mockPrisma.passkey.create).not.toHaveBeenCalled();
    });
  });

  describe("generatePasskeyAuthenticationOptions", () => {
    it("requires user verification", async () => {
      const options = await generatePasskeyAuthenticationOptions();

      expect(options).toMatchObject({
        rpId: RP_ID,
        userVerification: "required",
      });
    });
  });

  describe("verifyPasskeyAuthentication", () => {
    const verify = (response = authenticationResponse()) =>
      verifyPasskeyAuthentication({
        response,
        expectedChallenge: CHALLENGE,
      });

    it("returns the owner and updates counter and last use", async () => {
      mockPrisma.passkey.findUnique.mockResolvedValue(storedPasskey);

      await expect(verify()).resolves.toEqual({ userId: "user-1" });
      expect(mockPrisma.passkey.update).toHaveBeenCalledWith({
        where: { id: "passkey-1" },
        data: { counter: BigInt(5), lastUsedAt: expect.any(Date) },
      });
    });

    const withUserHandle = (userId: string) => {
      const response = authenticationResponse();
      return {
        ...response,
        response: {
          ...response.response,
          userHandle: Buffer.from(userId).toString("base64url"),
        },
      };
    };

    it("accepts the user handle of the owner", async () => {
      mockPrisma.passkey.findUnique.mockResolvedValue(storedPasskey);

      await expect(verify(withUserHandle("user-1"))).resolves.toEqual({
        userId: "user-1",
      });
    });

    it.each(["user-2", ""])(
      "rejects the user handle of another user (%j)",
      async (userId) => {
        mockPrisma.passkey.findUnique.mockResolvedValue(storedPasskey);

        await expect(verify(withUserHandle(userId))).resolves.toBeNull();
        expect(mockPrisma.passkey.update).not.toHaveBeenCalled();
      }
    );

    it("rejects an unknown credential", async () => {
      mockPrisma.passkey.findUnique.mockResolvedValue(null);

      await expect(verify()).resolves.toBeNull();
    });

    it.each([
      [
        "without user verification",
        authenticationResponse({ flags: USER_PRESENT }),
      ],
      ["with a counter that went back", authenticationResponse({ counter: 1 })],
    ])("rejects a response %s", async (_label, response) => {
      mockPrisma.passkey.findUnique.mockResolvedValue(storedPasskey);

      await expect(verify(response)).resolves.toBeNull();
      expect(mockPrisma.passkey.update).not.toHaveBeenCalled();
    });
  });
});

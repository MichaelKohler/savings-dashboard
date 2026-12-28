import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { COSEALG } from "@simplewebauthn/server/helpers";

import type { Passkey, User } from "~/generated/prisma/client";
import { prisma } from "~/lib/db.server";
import { getRelyingPartyConfig } from "~/lib/relyingParty.server";

export type { Passkey } from "~/generated/prisma/client";

export type PasskeySummary = Pick<
  Passkey,
  "id" | "name" | "transports" | "createdAt" | "lastUsedAt"
>;

// The library prefers ML-DSA-44 by default. Proton Pass registers such a passkey
// but then fails to sign in with it, so only offer widely supported algorithms.
const SUPPORTED_ALGORITHMS = [COSEALG.ES256, COSEALG.EdDSA, COSEALG.RS256];

const summarySelect = {
  id: true,
  name: true,
  transports: true,
  createdAt: true,
  lastUsedAt: true,
} as const;

export function listPasskeys(userId: User["id"]): Promise<PasskeySummary[]> {
  return prisma.passkey.findMany({
    where: { userId },
    select: summarySelect,
    orderBy: { createdAt: "desc" },
  });
}

export function createPasskey({
  userId,
  credentialId,
  publicKey,
  counter,
  transports,
  name,
}: Pick<
  Passkey,
  "userId" | "credentialId" | "publicKey" | "transports" | "name"
> & { counter: number }): Promise<PasskeySummary> {
  return prisma.passkey.create({
    data: {
      userId,
      credentialId,
      publicKey,
      counter: BigInt(counter),
      transports,
      name,
    },
    select: summarySelect,
  });
}

/** A count of 0 means the user has no passkey with this ID. */
export function deletePasskey({ id, userId }: Pick<Passkey, "id" | "userId">) {
  return prisma.passkey.deleteMany({ where: { id, userId } });
}

export async function generatePasskeyRegistrationOptions({
  userId,
  userName,
}: {
  userId: User["id"];
  userName: User["email"];
}) {
  const { rpName, rpID } = getRelyingPartyConfig();
  const existingPasskeys = await prisma.passkey.findMany({
    where: { userId },
    select: { credentialId: true, transports: true },
  });

  return generateRegistrationOptions({
    rpName,
    rpID,
    userName,
    userID: new TextEncoder().encode(userId),
    excludeCredentials: existingPasskeys.map(
      ({ credentialId, transports }) => ({ id: credentialId, transports })
    ),
    // Login asks for no email, so the passkey has to be discoverable
    authenticatorSelection: {
      residentKey: "required",
      userVerification: "required",
    },
    supportedAlgorithmIDs: SUPPORTED_ALGORITHMS,
  });
}

/** Stores the new passkey, or returns `null` if the response is not valid. */
export async function verifyPasskeyRegistration({
  userId,
  name,
  response,
  expectedChallenge,
}: {
  userId: User["id"];
  name: Passkey["name"];
  response: RegistrationResponseJSON;
  expectedChallenge: string;
}): Promise<PasskeySummary | null> {
  const { rpID, origin } = getRelyingPartyConfig();

  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
    });
  } catch (error) {
    console.error("Passkey registration verification failed", error);
    return null;
  }

  if (!verification.verified) return null;

  const { credential } = verification.registrationInfo;

  return createPasskey({
    userId,
    name,
    credentialId: credential.id,
    publicKey: credential.publicKey,
    counter: credential.counter,
    transports: credential.transports ?? [],
  });
}

export function generatePasskeyAuthenticationOptions() {
  const { rpID } = getRelyingPartyConfig();

  return generateAuthenticationOptions({
    rpID,
    userVerification: "required",
  });
}

/** Returns the owner of the passkey, or `null` if the response is not valid. */
export async function verifyPasskeyAuthentication({
  response,
  expectedChallenge,
}: {
  response: AuthenticationResponseJSON;
  expectedChallenge: string;
}): Promise<{ userId: User["id"] } | null> {
  const { rpID, origin } = getRelyingPartyConfig();

  // An undefined ID would not filter anything out
  if (!response?.id) return null;

  const passkey = await prisma.passkey.findUnique({
    where: { credentialId: response.id },
  });
  if (!passkey) return null;

  // Authenticators may omit the user handle, but if sent it must be the owner
  const { userHandle } = response.response;
  if (
    userHandle !== undefined &&
    Buffer.from(userHandle, "base64url").toString("utf8") !== passkey.userId
  ) {
    return null;
  }

  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: {
        id: passkey.credentialId,
        publicKey: new Uint8Array(passkey.publicKey),
        counter: Number(passkey.counter),
        transports: passkey.transports,
      },
    });
  } catch (error) {
    console.error("Passkey authentication verification failed", error);
    return null;
  }

  if (!verification.verified) return null;

  await prisma.passkey.update({
    where: { id: passkey.id },
    data: {
      counter: BigInt(verification.authenticationInfo.newCounter),
      lastUsedAt: new Date(),
    },
  });

  return { userId: passkey.userId };
}

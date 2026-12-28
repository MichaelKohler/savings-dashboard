import type { AstroCookies } from "astro";

import { prisma } from "~/lib/db.server";

export type PasskeyChallengePurpose = "registration" | "authentication";

interface ChallengeBinding {
  purpose: PasskeyChallengePurpose;
  userId?: string;
}

const COOKIE_NAME = "__passkey_challenge";
const CHALLENGE_TTL_SECONDS = 60 * 5;

/**
 * Stores a challenge server side and remembers it in its own cookie, so the
 * session cookie (and its lifetime) is never touched.
 */
export async function setPasskeyChallenge(
  cookies: AstroCookies,
  {
    purpose,
    userId,
    challenge,
  }: ChallengeBinding & {
    challenge: string;
  }
): Promise<void> {
  await prisma.passkeyChallenge.deleteMany({
    where: { expiresAt: { lte: new Date() } },
  });
  await prisma.passkeyChallenge.create({
    data: {
      challenge,
      purpose,
      userId: userId ?? null,
      expiresAt: new Date(Date.now() + CHALLENGE_TTL_SECONDS * 1000),
    },
  });

  cookies.set(COOKIE_NAME, challenge, {
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: CHALLENGE_TTL_SECONDS,
  });
}

/**
 * Returns the pending challenge at most once. Deleting the row is what makes a
 * replayed cookie fail.
 */
export async function consumePasskeyChallenge(
  cookies: AstroCookies,
  { purpose, userId }: ChallengeBinding
): Promise<string | null> {
  const challenge = cookies.get(COOKIE_NAME)?.value;
  if (!challenge) return null;

  cookies.delete(COOKIE_NAME, { path: "/" });

  const { count } = await prisma.passkeyChallenge.deleteMany({
    where: {
      challenge,
      purpose,
      userId: userId ?? null,
      expiresAt: { gt: new Date() },
    },
  });

  return count === 1 ? challenge : null;
}

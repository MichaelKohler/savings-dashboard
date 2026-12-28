import { defineAction, ActionError } from "astro:actions";
import { z } from "zod";

import {
  consumePasskeyChallenge,
  setPasskeyChallenge,
} from "~/lib/passkeyChallenge.server";
import { createRateLimiter } from "~/lib/rateLimit.server";
import { getRelyingPartyConfig } from "~/lib/relyingParty.server";
import { createUserSession, requireActionUserId } from "~/lib/session.server";
import { safeRedirect } from "~/lib/utils";
import {
  deletePasskey,
  generatePasskeyAuthenticationOptions,
  generatePasskeyRegistrationOptions,
  verifyPasskeyAuthentication,
  verifyPasskeyRegistration,
} from "~/models/passkey.server";
import { verifyLogin } from "~/models/user.server";

const PASSKEY_NAME_MAX_LENGTH = 64;
const LOGIN_FAILED_MESSAGE = "Passkey sign-in failed";

// Starting a login stores a challenge without requiring a user
const isLoginStartAllowed = createRateLimiter({ limit: 20, windowMs: 60_000 });

const password = z.string().min(1, "Password is required");
const base64url = z.base64url().min(1).max(100_000);

const credential = {
  id: base64url,
  rawId: base64url,
  type: z.literal("public-key"),
};

const registrationResponse = z.object({
  ...credential,
  response: z.object({
    clientDataJSON: base64url,
    attestationObject: base64url,
    transports: z.array(z.string().max(32)).max(10).optional(),
  }),
});

const authenticationResponse = z.object({
  ...credential,
  response: z.object({
    clientDataJSON: base64url,
    authenticatorData: base64url,
    signature: base64url,
    userHandle: z
      .string()
      .max(1024)
      .nullish()
      .transform((value) => value ?? undefined),
  }),
});

async function confirmPassword(locals: App.Locals, value: string) {
  const userId = requireActionUserId(locals);
  const user = await attempt("Failed to check the password", () =>
    verifyLogin(locals.user!.email, value)
  );

  if (!user) {
    // Not UNAUTHORIZED, which means that the session has expired
    throw new ActionError({ code: "FORBIDDEN", message: "Incorrect password" });
  }

  return { userId, email: user.email };
}

function assertPasskeysConfigured() {
  try {
    getRelyingPartyConfig();
  } catch (error) {
    console.error(error);
    throw new ActionError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Passkeys are not configured on this server",
    });
  }
}

async function attempt<T>(
  failureMessage: string,
  operation: () => Promise<T>
): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    console.error(failureMessage, error);
    throw new ActionError({
      code: "INTERNAL_SERVER_ERROR",
      message: failureMessage,
    });
  }
}

const isUniqueConstraintError = (error: unknown) =>
  error instanceof Error && "code" in error && error.code === "P2002";

export const startPasskeyRegistrationAction = defineAction({
  input: z.object({ password }),
  handler: async (input, context) => {
    const { userId, email } = await confirmPassword(
      context.locals,
      input.password
    );
    assertPasskeysConfigured();

    return attempt("Failed to start passkey registration", async () => {
      const options = await generatePasskeyRegistrationOptions({
        userId,
        userName: email,
      });
      await setPasskeyChallenge(context.cookies, {
        purpose: "registration",
        userId,
        challenge: options.challenge,
      });

      return { options };
    });
  },
});

export const finishPasskeyRegistrationAction = defineAction({
  input: z.object({
    name: z
      .string()
      .trim()
      .min(1, "Name is required")
      .max(
        PASSKEY_NAME_MAX_LENGTH,
        `Name must be at most ${PASSKEY_NAME_MAX_LENGTH} characters`
      ),
    response: registrationResponse,
  }),
  handler: async (input, context) => {
    const userId = requireActionUserId(context.locals);
    assertPasskeysConfigured();

    // Only startPasskeyRegistration issues a challenge for this user, so this
    // step cannot be reached without the password
    const expectedChallenge = await attempt("Failed to register passkey", () =>
      consumePasskeyChallenge(context.cookies, {
        purpose: "registration",
        userId,
      })
    );

    if (!expectedChallenge) {
      throw new ActionError({
        code: "BAD_REQUEST",
        message: "The passkey registration has expired. Please try again.",
      });
    }

    let passkey;
    try {
      passkey = await verifyPasskeyRegistration({
        userId,
        name: input.name,
        response: { ...input.response, clientExtensionResults: {} },
        expectedChallenge,
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ActionError({
          code: "CONFLICT",
          message: "This passkey is already registered",
        });
      }

      console.error("Failed to register passkey", error);
      throw new ActionError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Failed to register passkey",
      });
    }

    if (!passkey) {
      throw new ActionError({
        code: "BAD_REQUEST",
        message: "The passkey could not be verified",
      });
    }

    return { success: true };
  },
});

export const deletePasskeyAction = defineAction({
  accept: "form",
  input: z.object({
    passkeyId: z.string().min(1, "Passkey ID is required"),
    password,
  }),
  handler: async (input, context) => {
    const { userId } = await confirmPassword(context.locals, input.password);

    const { count } = await attempt("Failed to remove passkey", () =>
      deletePasskey({ id: input.passkeyId, userId })
    );

    if (count === 0) {
      throw new ActionError({
        code: "NOT_FOUND",
        message: "Passkey not found",
      });
    }

    return { success: true };
  },
});

export const startPasskeyLoginAction = defineAction({
  handler: async (_input, context) => {
    if (!isLoginStartAllowed(context.clientAddress)) {
      throw new ActionError({
        code: "TOO_MANY_REQUESTS",
        message: "Too many passkey sign-in attempts. Please try again later.",
      });
    }
    assertPasskeysConfigured();

    return attempt(LOGIN_FAILED_MESSAGE, async () => {
      const options = await generatePasskeyAuthenticationOptions();
      await setPasskeyChallenge(context.cookies, {
        purpose: "authentication",
        challenge: options.challenge,
      });

      return { options };
    });
  },
});

export const finishPasskeyLoginAction = defineAction({
  input: z.object({
    response: authenticationResponse,
    redirectTo: z.string().optional(),
    remember: z.boolean().optional(),
  }),
  handler: async (input, context) => {
    assertPasskeysConfigured();

    const result = await attempt(LOGIN_FAILED_MESSAGE, async () => {
      const expectedChallenge = await consumePasskeyChallenge(context.cookies, {
        purpose: "authentication",
      });
      if (!expectedChallenge) return null;

      return verifyPasskeyAuthentication({
        response: { ...input.response, clientExtensionResults: {} },
        expectedChallenge,
      });
    });

    if (!result) {
      throw new ActionError({
        code: "UNAUTHORIZED",
        message: LOGIN_FAILED_MESSAGE,
      });
    }

    const redirect = await createUserSession({
      cookies: context.cookies,
      userId: result.userId,
      remember: input.remember ?? false,
      redirectTo: safeRedirect(input.redirectTo, "/charts"),
    });

    return { success: true, redirect };
  },
});

export interface RelyingPartyConfig {
  rpName: string;
  rpID: string;
  origin: string;
}

const RP_NAME = "Savings Dashboard";

/**
 * Reads the environment on each call, so a missing value only breaks passkey
 * operations and not the whole app.
 */
export function getRelyingPartyConfig(): RelyingPartyConfig {
  const rpID = process.env.RP_ID;
  const origin = process.env.RP_ORIGIN;

  if (!rpID || !origin) {
    throw new Error(
      "Passkeys are not configured: set the RP_ID and RP_ORIGIN environment variables"
    );
  }

  return { rpName: RP_NAME, rpID, origin };
}

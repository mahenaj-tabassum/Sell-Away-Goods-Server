import { createRemoteJWKSet } from "jose";

let cached;

// Lazy init: env vars are guaranteed to be loaded and validated by now
export const getJwtConfig = () => {
  if (!cached) {
    const baseUrl = process.env.BETTER_AUTH_URL.replace(/\/+$/, "");
    const jwksUrl = `${baseUrl}/api/auth/jwks`;

    cached = {
      issuer: baseUrl,
      audience: baseUrl,
      // Keys are fetched once and cached; refetched automatically on key rotation
      jwks: createRemoteJWKSet(new URL(jwksUrl), {
        cacheMaxAge: 10 * 60 * 1000,
        cooldownDuration: 30 * 1000,
        timeoutDuration: 5000,
      }),
    };
  }
  return cached;
};

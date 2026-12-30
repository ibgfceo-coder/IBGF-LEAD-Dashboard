const LOOPBACK_HOST_HEADER_REGEX = /^127\.0\.0\.1(?::\d{1,5})?$/;

const LOOPBACK_IP_VALUES = new Set([
  "127.0.0.1",
  "::1",
  "::ffff:127.0.0.1",
]);

/**
 * Cloud / hosted platform environment variables that unconditionally disable
 * the local loopback testing bypass (non-spoofable server-side process env).
 */
const HOSTED_PLATFORM_ENV_KEYS = [
  "VERCEL",
  "VERCEL_ENV",
  "VERCEL_URL",
  "NETLIFY",
  "RAILWAY_ENVIRONMENT",
  "FLY_APP_NAME",
  "RENDER",
  "AWS_LAMBDA_FUNCTION_NAME",
  "K_SERVICE",
] as const;

/**
 * Headers added by external proxies, CDNs, public tunnels (ngrok, Cloudflare
 * Tunnel, etc.), or hosting edge layers. Presence of any of these
 * unconditionally disqualifies the local 127.0.0.1 testing bypass.
 *
 * Note: Next.js's own `next dev` internal router injects `x-forwarded-host`,
 * `x-forwarded-proto`, and occasionally `x-forwarded-for`, so those three are
 * validated strictly for loopback-only HTTP values rather than rejected
 * unconditionally when empty/loopback.
 */
const DISALLOWED_EXTERNAL_PROXY_HEADERS = [
  "forwarded",
  "cf-connecting-ip",
  "cf-ray",
  "x-vercel-id",
  "x-vercel-deployment-url",
  "x-vercel-forwarded-for",
  "x-original-host",
  "via",
  "ngrok-trace-id",
  "ngrok-skip-browser-warning",
  "fly-client-ip",
  "true-client-ip",
] as const;

export interface HeaderLookup {
  get(name: string): string | null;
}

function isHostedEnvironment(env: NodeJS.ProcessEnv): boolean {
  for (const key of HOSTED_PLATFORM_ENV_KEYS) {
    const value = env[key];
    if (value && value.trim() !== "" && value.trim() !== "0") {
      return true;
    }
  }
  return false;
}

function isStrictlyLoopbackIp(raw: string): boolean {
  return LOOPBACK_IP_VALUES.has(raw.trim().toLowerCase());
}

/**
 * Returns true strictly for local automated tests or explicit local synthetic
 * preview runs. Unconditionally false in production builds and hosted
 * environments.
 */
export function isSyntheticPreviewEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (env.NODE_ENV === "production") {
    return false;
  }

  if (isHostedEnvironment(env)) {
    return false;
  }

  return env.IBGF_SYNTHETIC_PREVIEW === "true";
}

/**
 * Strict local loopback testing bypass check.
 *
 * Enforces BOTH non-spoofable process/socket conditions AND request-level
 * tunnel/proxy defenses:
 *
 * Process / socket boundary (cannot be spoofed by HTTP clients):
 * 1. `NODE_ENV === "development"` (never production, never `next start`).
 * 2. Not running in any hosted/cloud platform environment.
 * 3. Server started via `npm run dev` (`scripts/dev-local.mjs`), which binds
 *    Next.js strictly to `-H 127.0.0.1` and sets `IBGF_LOCAL_BIND_HOST=127.0.0.1`.
 *
 * Request-level anti-tunnel / anti-proxy boundary:
 * 4. No external tunnel/proxy headers (`cf-connecting-ip`, `forwarded`, `via`,
 *    `x-vercel-*`, `ngrok-*`, etc.).
 * 5. `host` strictly matches `127.0.0.1` (optional port).
 * 6. If Next.js dev injects `x-forwarded-host`, it must strictly equal `host`
 *    (and match `127.0.0.1[:port]`).
 * 7. If Next.js dev injects `x-forwarded-proto`, it must strictly equal `http`.
 * 8. If `x-forwarded-for` or `x-real-ip` is present, every hop must be loopback
 *    (`127.0.0.1`, `::1`, or `::ffff:127.0.0.1`).
 *
 * Never reads query parameters, cookies, or browser storage.
 */
export function isLocalLoopbackDevBypassAllowed(
  requestHeaders: HeaderLookup,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (env.NODE_ENV !== "development") {
    return false;
  }

  if (isHostedEnvironment(env)) {
    return false;
  }

  if (env.IBGF_LOCAL_BIND_HOST !== "127.0.0.1") {
    return false;
  }

  for (const headerName of DISALLOWED_EXTERNAL_PROXY_HEADERS) {
    const val = requestHeaders.get(headerName);
    if (val !== null && val.trim() !== "") {
      return false;
    }
  }

  const host = requestHeaders.get("host")?.trim() ?? "";
  if (!LOOPBACK_HOST_HEADER_REGEX.test(host)) {
    return false;
  }

  const forwardedHost = requestHeaders.get("x-forwarded-host")?.trim();
  if (forwardedHost) {
    if (
      !LOOPBACK_HOST_HEADER_REGEX.test(forwardedHost) ||
      forwardedHost !== host
    ) {
      return false;
    }
  }

  const forwardedProto = requestHeaders.get("x-forwarded-proto")?.trim();
  if (forwardedProto && forwardedProto.toLowerCase() !== "http") {
    return false;
  }

  const forwardedFor = requestHeaders.get("x-forwarded-for")?.trim();
  if (forwardedFor) {
    const hops = forwardedFor.split(",").map((part) => part.trim());
    if (hops.length === 0 || hops.some((hop) => !isStrictlyLoopbackIp(hop))) {
      return false;
    }
  }

  const realIp = requestHeaders.get("x-real-ip")?.trim();
  if (realIp && !isStrictlyLoopbackIp(realIp)) {
    return false;
  }

  return true;
}

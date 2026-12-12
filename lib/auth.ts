/**
 * Single-user password gate.
 *
 * Off unless AUTH_PASSWORD is set, so local development stays frictionless — but the moment the
 * app is exposed to the internet, setting that one variable is what stops a stranger with the
 * URL reading and editing a year of training data.
 *
 * The cookie holds no secret: it's the expiry plus an HMAC of it, so it can't be forged without
 * the password and can't be replayed after it lapses.
 */
export const SESSION_COOKIE = "minmax_session";
const SESSION_DAYS = 30;

function encoder() {
  return new TextEncoder();
}

async function key(password: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", encoder().encode(password), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function createSessionToken(password: string): Promise<string> {
  const expiresAt = Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000;
  const payload = String(expiresAt);
  const signature = toHex(await crypto.subtle.sign("HMAC", await key(password), encoder().encode(payload)));
  return `${payload}.${signature}`;
}

export async function isValidSessionToken(token: string | undefined, password: string): Promise<boolean> {
  if (!token) return false;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return false;

  const expiresAt = Number(payload);
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) return false;

  const expected = toHex(await crypto.subtle.sign("HMAC", await key(password), encoder().encode(payload)));
  if (expected.length !== signature.length) return false;

  // Constant-time compare, so a wrong guess can't be narrowed down by timing.
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) {
    mismatch |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  }
  return mismatch === 0;
}

export const SESSION_MAX_AGE_SECONDS = SESSION_DAYS * 24 * 60 * 60;

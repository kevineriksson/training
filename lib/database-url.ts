/**
 * Resolves the two connection strings the app needs.
 *
 * The Supabase/Vercel integration injects its own variable names, so accepting those directly
 * means a deployment needs no hand-copied secrets — connect the integration and it works.
 * An explicit DATABASE_URL / DIRECT_URL still wins, for local overrides.
 */

/**
 * `pg` v8.23 reinterpreted `sslmode=require` as full certificate verification. Supabase's
 * pooler serves a chain that isn't in the default trust store, so every connection fails with
 * "self-signed certificate in certificate chain" unless we opt back into libpq's semantics,
 * where `require` means "encrypt, don't verify the chain".
 *
 * The traffic is still TLS-encrypted. Full verification would need Supabase's CA bundle
 * shipped alongside the app; the connection string already carries the credentials, so this is
 * the same posture as every other Supabase client.
 */
function withLibpqSslCompat(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    const sslmode = parsed.searchParams.get("sslmode");
    if (sslmode && ["require", "prefer", "verify-ca"].includes(sslmode) && !parsed.searchParams.has("uselibpqcompat")) {
      parsed.searchParams.set("uselibpqcompat", "true");
    }
    return parsed.toString();
  } catch {
    // Not a parseable URL — hand it back untouched and let the driver report the problem.
    return url;
  }
}

/** Runtime connection. Pooled, because serverless opens a new connection per request. */
export function resolveDatabaseUrl(): string | undefined {
  return withLibpqSslCompat(
    process.env.DATABASE_URL ||
      process.env.POSTGRES_PRISMA_URL || // Supabase/Vercel integration: pooled, pgbouncer=true
      process.env.POSTGRES_URL ||
      undefined
  );
}

/** Migrations. Must be a direct/session connection — DDL through a transaction pooler fails. */
export function resolveDirectUrl(): string | undefined {
  return withLibpqSslCompat(
    process.env.DIRECT_URL ||
      process.env.POSTGRES_URL_NON_POOLING || // Supabase/Vercel integration: port 5432
      process.env.DATABASE_URL ||
      process.env.POSTGRES_PRISMA_URL ||
      undefined
  );
}

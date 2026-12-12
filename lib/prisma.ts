import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/lib/generated/prisma/client";
import { resolveDatabaseUrl } from "@/lib/database-url";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient(): PrismaClient {
  const connectionString = resolveDatabaseUrl();
  if (!connectionString) {
    throw new Error(
      "No database connection string. Set DATABASE_URL, or connect the Supabase integration " +
        "which provides POSTGRES_PRISMA_URL."
    );
  }
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

/**
 * Created on first use rather than at import. A build machine evaluates these modules while
 * collecting page data, and connecting there is both unnecessary and a way to fail a deploy for
 * a reason that has nothing to do with the code.
 *
 * The instance is cached on globalThis so hot reloads and warm serverless invocations reuse one
 * pool instead of opening a connection per request.
 */
export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, property, receiver) {
    const client = (globalForPrisma.prisma ??= createClient());
    return Reflect.get(client, property, receiver);
  },
});

import "dotenv/config";
import { defineConfig } from "prisma/config";
import { resolveDirectUrl } from "./lib/database-url";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // Migrations run DDL, which a transaction-mode pooler rejects — so the CLI uses the direct
    // connection while the app keeps using the pooled one.
    url: resolveDirectUrl(),
  },
});

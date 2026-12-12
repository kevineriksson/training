import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The git repo root is the home directory (unrelated to this project) — pin Turbopack's
  // root explicitly so it doesn't try to include unrelated lockfiles from up the tree.
  turbopack: {
    root: __dirname,
  },
  // A self-contained server bundle for containers and VPS hosting. Vercel does its own output
  // tracing and chokes on the standalone layout ("next-server.js.nft.json" not found), so it's
  // left on the default there.
  output: process.env.VERCEL ? undefined : "standalone",
  // The exercise catalogue is read at request time through a path built at runtime, which the
  // dependency tracer can't see. Naming it explicitly keeps it in the deployed bundle.
  outputFileTracingIncludes: {
    "/**": ["./data/exercise-library.json"],
  },
};

export default nextConfig;

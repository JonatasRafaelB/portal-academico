import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Note: the default request body limit for route handlers is 10 MB, which
  // comfortably covers the SigEduc .xlsx report (~1–2 MB) — no override needed.
  // "standalone" emits a self-contained production server (.next/standalone)
  // that can be deployed to Docker without installing node_modules.
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

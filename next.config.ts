import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // resvg ships a native binary; the bundled fallback fonts are read from disk at render time.
  serverExternalPackages: ["@resvg/resvg-js"],
  outputFileTracingIncludes: { "/**": ["./src/features/composer/fonts/*.ttf"] },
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

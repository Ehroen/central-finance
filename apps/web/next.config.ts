import type { NextConfig } from "next";

// Le site ne contient que les écrans : tout /api/… part vers la passerelle,
// qui identifie le membre et transmet au bon service.
const GATEWAY_URL = process.env.CF_GATEWAY_URL ?? "http://localhost:4000";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Le paquet partagé est en TypeScript : Next le compile avec le site.
  transpilePackages: ["@cf/domain"],
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${GATEWAY_URL}/api/:path*` }];
  },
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

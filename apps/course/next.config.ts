import type { NextConfig } from "next";
import { basePath } from "./paths";

const config: NextConfig = {
  basePath,
  // Distinguish the old lowercase address from the canonical course path.
  experimental: { caseSensitiveRoutes: true },
  async redirects() {
    return [
      {
        source: "/6s190/:path*",
        destination: `${basePath}/:path*`,
        basePath: false,
        permanent: true,
      },
    ];
  },
  devIndicators: false,
  images: { unoptimized: true },
};

export default config;

import type { NextConfig } from "next";
import { basePath } from "./paths";

const config: NextConfig = {
  basePath,
  // Keep the numeric loopback origin identical for Google's authorization and token requests.
  skipProxyUrlNormalize: process.env.AUTH_URL?.startsWith("http://127.0.0.1:") === true,
  // Distinguish the old lowercase address from the canonical course path.
  experimental: { caseSensitiveRoutes: true },
  async redirects() {
    // Vercel handles the case-sensitive redirect in vercel.json.
    if (process.env.VERCEL) return [];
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

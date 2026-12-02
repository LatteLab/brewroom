import type { NextConfig } from "next";
import { basePath } from "./paths";

const config: NextConfig = {
  basePath,
  devIndicators: false,
  images: { unoptimized: true },
};

export default config;

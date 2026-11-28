import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The sandbox preview panel reaches the dev server through a proxy domain;
  // allow its dev-origin resource requests. Harmless in production.
  allowedDevOrigins: ["127.0.0.1", "localhost"],
};

export default nextConfig;

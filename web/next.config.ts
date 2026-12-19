import type { NextConfig } from "next";

// Every page here depends on the signed-in user, so they render per request.
// Cache Components is left off: it would require Suspense around each data read.
const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
};

export default nextConfig;

import type { NextConfig } from 'next';
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Optional isolated output for browser integration tests; production uses .next.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  allowedDevOrigins: ['*.e2b.app'],
};
export default nextConfig;

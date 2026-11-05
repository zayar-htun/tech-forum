import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  poweredByHeader: false, // don't advertise the framework in every response
};

export default nextConfig;

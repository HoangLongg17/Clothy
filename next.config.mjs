/** @type {import('next').NextConfig} */
const nextConfig = {
  // Resolve public slugs before streaming so unavailable products return HTTP 404.
  cacheComponents: false,
  devIndicators: false,
};

export default nextConfig;

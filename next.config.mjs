/** @type {import('next').NextConfig} */
const nextConfig = {
  // Resolve public slugs before streaming so unavailable products return HTTP 404.
  cacheComponents: false,
  // Send product metadata in the initial HTML head, including for non-JS readers.
  htmlLimitedBots: /.*/,
  devIndicators: false,
};

export default nextConfig;

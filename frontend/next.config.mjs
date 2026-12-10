/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Lets the E2E suite build and serve its own copy without clobbering a running `next dev`.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // The dev badge sits bottom-left, on top of the tab bar's first tab.
  devIndicators: false,
  images: {
    unoptimized: true,
  },
};

export default nextConfig;

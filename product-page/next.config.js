/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  images: {
    remotePatterns: [{ protocol: 'https', hostname: 'media.carzo.com.ua', pathname: '/content/**' }],
    deviceSizes: [360, 480, 640, 768, 960, 1280, 1920],
    minimumCacheTTL: 60,
  },
  async redirects() {
    return [
      {
        source: '/home',
        destination: '/',
        permanent: true,
      },
    ];
  },
  async headers() {
    // Preview/development must stay out of the index. The legacy URL checks also
    // catch the separate staging project, which deploys with VERCEL_ENV=production.
    const isNonProduction =
      (Boolean(process.env.VERCEL_ENV) && process.env.VERCEL_ENV !== 'production') ||
      Boolean(process.env.VERCEL_URL?.includes('staging')) ||
      Boolean(process.env.NEXT_PUBLIC_SITE_URL?.includes('staging'));

    const securityHeaders = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      {
        key: 'Content-Security-Policy',
        value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
      },
    ];

    return [
      {
        source: '/:path*',
        headers: [
          ...securityHeaders,
          ...(isNonProduction ? [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] : []),
        ],
      },
      {
        // Generated names contain a source hash and size; replacements get new URLs.
        source: '/media/seat-back-protector/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: '/media/home-badges-:hash.webp',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ];
  },
};

module.exports = nextConfig;

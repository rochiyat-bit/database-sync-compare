/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  swcMinify: true,
  experimental: {
    serverActions: {
      bodySizeLimit: '10mb',
    },
  },
  webpack: (config, { isServer }) => {
    // Fix for Sequelize in Next.js
    if (isServer) {
      config.externals.push({
        'pg-native': 'pg-native',
        'better-sqlite3': 'better-sqlite3',
        'mysql2': 'mysql2',
        'oracledb': 'oracledb',
        'pg-query-stream': 'pg-query-stream',
        'sqlite3': 'sqlite3',
        'tedious': 'tedious',
      });
    }
    return config;
  },
  // Security headers
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'X-DNS-Prefetch-Control',
            value: 'on'
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload'
          },
          {
            key: 'X-Frame-Options',
            value: 'SAMEORIGIN'
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff'
          },
          {
            key: 'X-XSS-Protection',
            value: '1; mode=block'
          },
          {
            key: 'Referrer-Policy',
            value: 'origin-when-cross-origin'
          }
        ]
      }
    ];
  },
  // Environment variables exposed to browser
  env: {
    APP_URL: process.env.APP_URL,
  },
};

module.exports = nextConfig;

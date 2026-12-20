/** @type {import('next').NextConfig} */
const isDev = process.env.NODE_ENV === 'development';

const nextConfig = {
  reactStrictMode: true,
  ...(isDev
    ? {
        async rewrites() {
          const backend = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
          return [
            { source: '/api/:path*', destination: `${backend}/api/:path*` },
            { source: '/preview/:path*', destination: `${backend}/preview/:path*` },
          ];
        },
      }
    : {
        output: 'export',
        distDir: 'out',
      }),
};

module.exports = nextConfig;

import type {NextConfig} from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  // Allow access to remote image placeholder.
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'picsum.photos',
        port: '',
        pathname: '/**', // This allows any path under the hostname
      },
    ],
  },
  output: 'standalone',
  transpilePackages: ['motion'],
  async rewrites() {
    return {
      beforeFiles: [
        { source: '/llms', destination: '/llms.txt' },
        { source: '/llvm', destination: '/llms.txt' },
        { source: '/llvm.txt', destination: '/llms.txt' },
        { source: '/llms-full', destination: '/llms-full.txt' },
        { source: '/llvm-full', destination: '/llms-full.txt' },
        { source: '/llvm-full.txt', destination: '/llms-full.txt' },
        { source: '/docs/:slug.md', destination: '/md/docs/:slug' },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
  async headers() {
    return [
      {
        source: '/(|docs|docs/:path*|changelog)',
        headers: [
          {
            key: 'Link',
            value: '<https://nurdb.vz.gay/llms.txt>; rel="alternate"; type="text/markdown"',
          },
        ],
      },
    ];
  },
  webpack: (config, {dev}) => {
    // HMR is disabled in AI Studio via DISABLE_HMR env var.
    // Do not modify—file watching is disabled to prevent flickering during agent edits.
    if (dev && process.env.DISABLE_HMR === 'true') {
      config.watchOptions = {
        ignored: /.*/,
      };
    }
    return config;
  },
};

export default nextConfig;

import bundleAnalyzer from '@next/bundle-analyzer';
import type { NextConfig } from 'next';

const IMMUTABLE_CACHE_HEADER = {
  key: 'Cache-Control',
  value: 'public, max-age=31536000, immutable'
};

const SECURITY_HEADERS = [
  { key: 'X-DNS-Prefetch-Control', value: 'on' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()' },
  { key: 'X-XSS-Protection', value: '1; mode=block' }
] as const;

const WEBHOOK_CORS_HEADERS = [
  { key: 'Access-Control-Allow-Origin', value: '*' },
  { key: 'Access-Control-Allow-Methods', value: 'GET, POST, OPTIONS' },
  { key: 'Access-Control-Allow-Headers', value: 'Content-Type, X-Callback-Signature, X-Callback-Event, Authorization' }
] as const;

const STOREFRONT_CORS_HEADERS = [
  { key: 'Access-Control-Allow-Origin', value: '*' },
  { key: 'Access-Control-Allow-Methods', value: 'GET, POST, OPTIONS' },
  { key: 'Access-Control-Allow-Headers', value: 'Content-Type, Authorization' }
] as const;

const ADMIN_CORS_HEADERS = [
  { key: 'Access-Control-Allow-Credentials', value: 'true' },
  { key: 'Access-Control-Allow-Methods', value: 'GET, POST, PUT, DELETE, OPTIONS' },
  { key: 'Access-Control-Allow-Headers', value: 'Content-Type, Authorization' }
] as const;

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === 'true',
  openAnalyzer: process.env.NODE_ENV !== 'production'
});

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: 'standalone',
  compress: false,
  experimental: {
    esmExternals: true
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'cdn.jsdelivr.net'
      },
      {
        protocol: 'https',
        hostname: 'logoeps.com'
      },
      {
        protocol: 'https',
        hostname: 'static.wikia.nocookie.net'
      },
      {
        protocol: 'https',
        hostname: 'seeklogo.com'
      },
      {
        protocol: 'https',
        hostname: 'play-lh.googleusercontent.com'
      },
      {
        protocol: 'https',
        hostname: 'gketrrildizogcuhhkwh.supabase.co'
      },
      {
        protocol: 'https',
        hostname: 'assets.tokopay.id'
      },
      {
        protocol: 'https',
        hostname: 'sakurupiah.id'
      },
      {
        protocol: 'https',
        hostname: '*.supabase.co'
      },
      {
        protocol: 'https',
        hostname: 'sekalipay.com'
      }
    ]
  },
  serverExternalPackages: ['jszip', 'pdfkit', 'isomorphic-dompurify'],
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [...SECURITY_HEADERS],
      },
      {
        source: '/fonts/(.*)',
        headers: [IMMUTABLE_CACHE_HEADER]
      },
      {
        source: '/_next/static/(.*)',
        headers: [IMMUTABLE_CACHE_HEADER]
      },
      {
        source: '/api/webhook/:path*',
        headers: [...WEBHOOK_CORS_HEADERS]
      },
      {
        source: '/api/storefront/:path*',
        headers: [...STOREFRONT_CORS_HEADERS]
      },
      {
        source: '/api/super-admin/:path*',
        headers: [...ADMIN_CORS_HEADERS]
      }
    ];
  }
};

export default withBundleAnalyzer(nextConfig);

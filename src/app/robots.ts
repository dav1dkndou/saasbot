import type { MetadataRoute } from 'next'

const DEFAULT_BASE_URL = 'https://runcubes.obscuralab.online'

const ALLOW_PATHS = [
  '/',
  '/store',
  '/store/*',
  '/privacy',
  '/terms',
  '/cookies'
]

const DISALLOW_PATHS = [
  '/dashboard/*',
  '/auth/*',
  '/api/*',
  '/super-admin/*',
  '/_next/*',
  '/admin/*'
]

const RULES: MetadataRoute.Robots['rules'] = [
  {
    userAgent: '*',
    allow: ALLOW_PATHS,
    disallow: DISALLOW_PATHS
  },
  {
    userAgent: 'Googlebot',
    allow: ALLOW_PATHS,
    disallow: DISALLOW_PATHS
  }
]

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || DEFAULT_BASE_URL

  return {
    rules: RULES,
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl
  }
}

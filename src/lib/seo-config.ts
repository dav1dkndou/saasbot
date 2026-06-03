import type { Metadata } from 'next'

type SeoConfig = {
    defaultTitle: string
    titleTemplate: string
    description: string
    siteName: string
    url: string
    ogImage: string
    twitterHandle: string
    keywords: string[]
}

type GeneratePageMetadataParams = {
    title?: string
    description?: string
    image?: string
    noIndex?: boolean
}

const DEFAULT_APP_URL = 'https://runcubes.obscuralab.online'

function normalizeBaseUrl(url: string): string {
    return url.endsWith('/') ? url.slice(0, -1) : url
}

function toAbsoluteUrl(pathOrUrl: string, baseUrl: string): string {
    if (/^https?:\/\//i.test(pathOrUrl)) {
        return pathOrUrl
    }

    const normalizedPath = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`
    return `${baseUrl}${normalizedPath}`
}

const baseUrl = normalizeBaseUrl(process.env.NEXT_PUBLIC_APP_URL || DEFAULT_APP_URL)

export const seoConfig: SeoConfig = {
    defaultTitle: 'RuncubesApps - Platform Toko Digital & Bot Telegram',
    titleTemplate: '%s | RuncubesApps',
    description: 'Buat toko online otomatis dengan integrasi Bot Telegram & Payment Gateway. Jual produk digital, fisik, dan PPOB dengan mudah.',
    siteName: 'RuncubesApps',
    url: baseUrl,
    ogImage: toAbsoluteUrl('/og-image.jpg', baseUrl),
    twitterHandle: process.env.NEXT_PUBLIC_TWITTER_HANDLE || '@Runcubesapps',
    keywords: [
        'toko online',
        'bot telegram',
        'payment gateway',
        'produk digital',
        'ppob',
        'toko otomatis',
        'runcubes',
        'smm panel'
    ]
}

export function generatePageMetadata({
    title,
    description,
    image,
    noIndex = false
}: GeneratePageMetadataParams = {}): Metadata {
    const resolvedTitle = title ? seoConfig.titleTemplate.replace('%s', title) : seoConfig.defaultTitle
    const resolvedDescription = description || seoConfig.description
    const resolvedImage = toAbsoluteUrl(image || seoConfig.ogImage, seoConfig.url)

    return {
        title: resolvedTitle,
        description: resolvedDescription,
        keywords: seoConfig.keywords,
        robots: noIndex ? { index: false, follow: false } : { index: true, follow: true },
        openGraph: {
            type: 'website',
            locale: 'id_ID',
            url: seoConfig.url,
            title: resolvedTitle,
            description: resolvedDescription,
            siteName: seoConfig.siteName,
            images: [
                {
                    url: resolvedImage,
                    width: 1200,
                    height: 630,
                    alt: resolvedTitle
                }
            ]
        },
        twitter: {
            card: 'summary_large_image',
            title: resolvedTitle,
            description: resolvedDescription,
            images: [resolvedImage],
            creator: seoConfig.twitterHandle
        },
        icons: {
            icon: '/favicon.ico',
            shortcut: '/favicon.ico',
            apple: '/apple-touch-icon.png'
        },
        metadataBase: new URL(seoConfig.url)
    }
}

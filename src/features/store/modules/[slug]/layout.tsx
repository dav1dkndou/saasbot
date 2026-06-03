import { type Metadata } from 'next'
import { type ReactNode } from 'react'
import { createServiceRoleSupabase } from '@/lib/supabase'
import { StorefrontClientWrapper } from '@/components/storefront/StorefrontClientWrapper'

type Params = { slug: string }

interface Props {
  params: Promise<Params>
  children: ReactNode
}

type StoreRow = {
  name: string | null
  description: string | null
  logo_url: string | null
}

type BotRow = {
  name: string | null
  description: string | null
  username: string | null
  stores: StoreRow | StoreRow[] | null
}

const BOT_SELECT = `
  name,
  description,
  username,
  stores (
    name,
    description,
    logo_url
  )
`

const DEFAULT_METADATA: Metadata = {
  title: 'Toko Digital | RuncubesApps',
  description: 'Toko digital dengan berbagai produk premium. Transaksi aman dan otomatis 24/7.'
}

function firstItem<T>(value: T | T[] | null | undefined): T | null {
  if (!value) {
    return null
  }

  return Array.isArray(value) ? value[0] ?? null : value
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const resolvedParams = await params
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || ''

  try {
    const supabase = createServiceRoleSupabase()

    const { data: bot, error } = await supabase
      .from('bots')
      .select(BOT_SELECT)
      .eq('slug', resolvedParams.slug.toLowerCase())
      .single()

    if (error) {
      console.error('Error fetching store metadata:', error)
    }

    if (bot) {
      const typedBot = bot as BotRow
      const store = firstItem(typedBot.stores)
      const storeName = store?.name || typedBot.name || 'Store'
      const storeDescription = store?.description || typedBot.description || 'Toko digital dengan berbagai produk premium'
      const logoUrl = store?.logo_url || null

      return {
        title: `${storeName} - Toko Digital | RuncubesApps`,
        description: storeDescription.slice(0, 160),
        keywords: [
          storeName,
          'toko digital',
          'akun premium',
          'produk digital',
          typedBot.username ? `@${typedBot.username}` : '',
          'telegram shop',
          'beli akun'
        ].filter(Boolean),
        openGraph: {
          title: `${storeName} - Toko Digital`,
          description: storeDescription.slice(0, 160),
          type: 'website',
          locale: 'id_ID',
          siteName: 'RuncubesApps',
          url: `${baseUrl}/store/${resolvedParams.slug}`,
          ...(logoUrl && {
            images: [
              {
                url: logoUrl,
                width: 512,
                height: 512,
                alt: storeName
              }
            ]
          })
        },
        twitter: {
          card: 'summary',
          title: `${storeName} - Toko Digital`,
          description: storeDescription.slice(0, 160),
          ...(logoUrl && { images: [logoUrl] })
        },
        robots: {
          index: true,
          follow: true,
          googleBot: {
            index: true,
            follow: true,
            'max-video-preview': -1,
            'max-image-preview': 'large',
            'max-snippet': -1
          }
        },
        alternates: {
          canonical: `${baseUrl}/store/${resolvedParams.slug}`
        }
      }
    }
  } catch (error) {
    console.error('Error fetching store metadata:', error)
  }

  return DEFAULT_METADATA
}

export default async function StoreSlugLayout({ children, params }: Props) {
  const resolvedParams = await params

  return (
    <StorefrontClientWrapper slug={resolvedParams.slug}>
      {children}
    </StorefrontClientWrapper>
  )
}

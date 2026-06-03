import { type Metadata } from 'next'
import { type ReactNode } from 'react'
import { createServiceRoleSupabase } from '@/lib/supabase'

type Params = { slug: string; productId: string }

interface Props {
    params: Promise<Params>
    children: ReactNode
}

interface BotRelation {
    name: string
    username: string
    slug: string
}

interface StoreRelation {
    id: string
    name: string
    logo_url: string | null
    bot_id: string
    bots: BotRelation | BotRelation[] | null
}

interface ProductRecord {
    id: string
    name: string
    description: string | null
    price: number
    image_url: string | null
    category: string | null
    stock: number
    product_type: string
    stores: StoreRelation | StoreRelation[] | null
}

const PRODUCT_SELECT = `
id,
name,
description,
price,
image_url,
category,
stock,
product_type,
stores (
  id,
  name,
  logo_url,
  bot_id,
  bots (
    name,
    username,
    slug
  )
)
`

const DEFAULT_NOT_FOUND_METADATA: Metadata = {
    title: 'Produk Tidak Ditemukan | RuncubesApps',
    description: 'Produk yang Anda cari tidak tersedia.'
}

const DEFAULT_FALLBACK_METADATA: Metadata = {
    title: 'Produk Digital | Runcubesapps',
    description: 'Temukan berbagai produk digital berkualitas di Runcubesapps.'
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

        const { data: product, error: productError } = await supabase
            .from('products')
            .select(PRODUCT_SELECT)
            .eq('id', resolvedParams.productId)
            .single()

        if (productError || !product) {
            return DEFAULT_NOT_FOUND_METADATA
        }

        const typedProduct = product as ProductRecord
        const store = firstItem(typedProduct.stores)
        const bot = firstItem(store?.bots)
        const storeName = store?.name || 'Toko Digital'
        const productName = typedProduct.name
        const productDescription = typedProduct.description?.slice(0, 160) || `${productName} tersedia di ${storeName}`
        const productImage = typedProduct.image_url || store?.logo_url
        const productPrice = new Intl.NumberFormat('id-ID', {
            style: 'currency',
            currency: 'IDR',
            minimumFractionDigits: 0
        }).format(typedProduct.price)

        return {
            title: `${productName} - ${storeName} | Runcubesapps`,
            description: productDescription,
            keywords: [
                productName,
                typedProduct.category || '',
                storeName,
                'beli online',
                'produk digital',
                typedProduct.product_type === 'digital' ? 'akun premium' : '',
                bot?.username ? `@${bot.username}` : ''
            ].filter(Boolean),
            openGraph: {
                title: `${productName} - ${productPrice}`,
                description: productDescription,
                type: 'website',
                locale: 'id_ID',
                siteName: 'Runcubesapps',
                url: `${baseUrl}/store/${resolvedParams.slug}/product/${resolvedParams.productId}`,
                ...(productImage && {
                    images: [
                        {
                            url: productImage,
                            width: 800,
                            height: 800,
                            alt: productName
                        }
                    ]
                })
            },
            twitter: {
                card: 'summary_large_image',
                title: `${productName} - ${productPrice}`,
                description: productDescription,
                ...(productImage && { images: [productImage] })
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
                canonical: `${baseUrl}/store/${resolvedParams.slug}/product/${resolvedParams.productId}`
            }
        }
    } catch (error) {
        console.error('Error generating product metadata:', error)
        return DEFAULT_FALLBACK_METADATA
    }
}

export default async function ProductLayout({ children }: Props) {
    return <>{children}</>
}

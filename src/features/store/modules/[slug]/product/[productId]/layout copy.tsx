import { Metadata } from 'next'
import { createServiceRoleSupabase } from '@/lib/supabase'

interface Props {
    params: Promise<{ slug: string; productId: string }>
    children: React.ReactNode
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string; productId: string }> }): Promise<Metadata> {
    const resolvedParams = await params
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || ''

    try {
        const supabase = createServiceRoleSupabase()

        // Fetch product data
        const { data: product, error: productError } = await supabase
            .from('products')
            .select(`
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
      `)
            .eq('id', resolvedParams.productId)
            .single()

        if (productError || !product) {
            return {
                title: 'Produk Tidak Ditemukan | RuncubesApps',
                description: 'Produk yang Anda cari tidak tersedia.',
            }
        }

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const store = product.stores as any
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const bot = store?.bots as any
        const storeName = store?.name || 'Toko Digital'
        const productName = product.name
        const productDescription = product.description?.slice(0, 160) || `${productName} tersedia di ${storeName}`
        const productImage = product.image_url || store?.logo_url
        const productPrice = new Intl.NumberFormat('id-ID', {
            style: 'currency',
            currency: 'IDR',
            minimumFractionDigits: 0,
        }).format(product.price)

        return {
            title: `${productName} - ${storeName} | Runcubesapps`,
            description: productDescription,
            keywords: [
                productName,
                product.category || '',
                storeName,
                'beli online',
                'produk digital',
                product.product_type === 'digital' ? 'akun premium' : '',
                bot?.username ? `@${bot.username}` : '',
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
                            alt: productName,
                        },
                    ],
                }),
            },
            twitter: {
                card: 'summary_large_image',
                title: `${productName} - ${productPrice}`,
                description: productDescription,
                ...(productImage && { images: [productImage] }),
            },
            robots: {
                index: true,
                follow: true,
                googleBot: {
                    index: true,
                    follow: true,
                    'max-video-preview': -1,
                    'max-image-preview': 'large',
                    'max-snippet': -1,
                },
            },
            alternates: {
                canonical: `${baseUrl}/store/${resolvedParams.slug}/product/${resolvedParams.productId}`,
            },
        }
    } catch (error) {
        console.error('Error generating product metadata:', error)
        return {
            title: 'Produk Digital | Runcubesapps',
            description: 'Temukan berbagai produk digital berkualitas di Runcubesapps.',
        }
    }
}

export default async function ProductLayout({ children }: Props) {
    return <>{children}</>
}

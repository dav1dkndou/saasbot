import { type Metadata } from 'next'
import { type ReactNode } from 'react'

export const metadata: Metadata = {
    title: 'Marketplace - Temukan Produk Digital Terbaik',
    description: 'Jelajahi ratusan toko digital terpercaya. Temukan akun premium Netflix, Spotify, Canva, ChatGPT dan produk digital lainnya dengan harga terjangkau. Transaksi aman dan otomatis 24/7.',
    keywords: [
        'marketplace digital',
        'akun premium murah',
        'jual akun netflix',
        'jual akun spotify',
        'akun canva pro',
        'chatgpt plus murah',
        'toko digital indonesia',
        'produk digital terpercaya',
        'beli akun premium',
        'reseller akun premium'
    ],
    openGraph: {
        title: 'Marketplace - Temukan Produk Digital Terbaik',
        description: 'Jelajahi ratusan toko digital terpercaya. Temukan akun premium dengan harga terjangkau.',
        type: 'website',
        locale: 'id_ID',
        siteName: 'Runcubesapps'
    },
    twitter: {
        card: 'summary_large_image',
        title: 'Marketplace - Produk Digital Terbaik',
        description: 'Temukan akun premium Netflix, Spotify, Canva dan lainnya dengan harga terjangkau.'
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
}

export default function StoreLayout({
    children,
}: {
    children: ReactNode
}) {
    return children
}

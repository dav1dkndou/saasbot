import type { ReactNode } from 'react'
import type { Metadata } from 'next'
import { generatePageMetadata } from '@/lib/seo-config'

export const metadata: Metadata = generatePageMetadata({
    title: 'Syarat dan Ketentuan',
    description: 'Syarat dan ketentuan penggunaan layanan RuncubesApps. Baca perjanjian penggunaan platform bot Telegram dan toko digital kami.',
})

export default function TermsLayout({
    children,
}: {
    children: ReactNode
}) {
    return children
}

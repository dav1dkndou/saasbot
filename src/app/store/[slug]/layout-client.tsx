'use client'

import { ReactNode, use } from 'react'
import { CartProvider } from '@/contexts/cart'
import { StoreProvider } from '@/contexts/store'

export default function StorefrontLayoutClient({
    children,
    params
}: {
    children: ReactNode
    params: Promise<{ slug: string }>
}) {
    const resolvedParams = use(params)

    return (
        <StoreProvider slug={resolvedParams.slug}>
            <CartProvider storeSlug={resolvedParams.slug}>
                {children}
            </CartProvider>
        </StoreProvider>
    )
}

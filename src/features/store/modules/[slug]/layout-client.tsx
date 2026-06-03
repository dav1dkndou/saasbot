'use client'

import { type ReactNode, use } from 'react'
import { CartProvider } from '@/contexts/cart'
import { StoreProvider } from '@/contexts/store'

type StorefrontLayoutClientProps = {
    children: ReactNode
    params: Promise<{ slug: string }>
}

export default function StorefrontLayoutClient({
    children,
    params
}: StorefrontLayoutClientProps) {
    const resolvedParams = use(params)

    return (
        <StoreProvider slug={resolvedParams.slug}>
            <CartProvider storeSlug={resolvedParams.slug}>
                {children}
            </CartProvider>
        </StoreProvider>
    )
}

'use client'

import { ReactNode } from 'react'
import { CartProvider } from '@/contexts/cart'
import { StoreProvider } from '@/contexts/store'

export function StorefrontClientWrapper({
    children,
    slug
}: {
    children: ReactNode
    slug: string
}) {
    return (
        <StoreProvider slug={slug}>
            <CartProvider storeSlug={slug}>
                {children}
            </CartProvider>
        </StoreProvider>
    )
}

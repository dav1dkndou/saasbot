'use client'

import { type ReactNode } from 'react'
import { CartProvider } from '@/contexts/cart'
import { StoreProvider } from '@/contexts/store'

type ClientWrapperProps = {
    children: ReactNode
    slug: string
}

export function ClientWrapper({ children, slug }: ClientWrapperProps) {
    return (
        <StoreProvider slug={slug}>
            <CartProvider storeSlug={slug}>
                {children}
            </CartProvider>
        </StoreProvider>
    )
}

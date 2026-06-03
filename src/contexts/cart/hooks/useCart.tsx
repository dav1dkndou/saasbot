import { useContext } from 'react'
import { CartContext } from '../providers/CartProvider'

const CART_PROVIDER_ERROR = 'useCart must be used within a CartProvider'

export function useCart() {
    const context = useContext(CartContext)

    if (context === undefined) {
        throw new Error(CART_PROVIDER_ERROR)
    }

    return context
}

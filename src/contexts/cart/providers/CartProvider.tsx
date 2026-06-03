import type { CartContextType, CartItem, CartItemInput } from '@/features/dashboard'
import { createContext, useEffect, useState, type ReactNode } from 'react'

export const CartContext = createContext<CartContextType | undefined>(undefined)

interface CartProviderProps {
    children: ReactNode
    storeSlug: string
}

const DEFAULT_ITEM_QUANTITY = 1

const parseStoredCart = (rawValue: string | null): CartItem[] => {
    if (!rawValue) {
        return []
    }

    try {
        const parsedValue = JSON.parse(rawValue)
        return Array.isArray(parsedValue) ? (parsedValue as CartItem[]) : []
    } catch {
        return []
    }
}

const toSafeQuantity = (requestedQuantity: number, stock: number) => Math.min(Math.max(DEFAULT_ITEM_QUANTITY, requestedQuantity), stock)

export function CartProvider({
    children,
    storeSlug
}: CartProviderProps) {
    const [items, setItems] = useState<CartItem[]>([])
    const [isOpen, setIsOpen] = useState(false)
    const [isInitialized, setIsInitialized] = useState(false)
    const storageKey = `cart_${storeSlug}`

    useEffect(() => {
        if (typeof window === 'undefined') {
            return
        }

        const storedItems = parseStoredCart(localStorage.getItem(storageKey))
        setItems(storedItems)
        setIsInitialized(true)
    }, [storageKey])

    useEffect(() => {
        if (!isInitialized || typeof window === 'undefined') {
            return
        }

        localStorage.setItem(storageKey, JSON.stringify(items))
    }, [items, storageKey, isInitialized])

    const addItem = (newItem: CartItemInput) => {
        setItems((prevItems) => {
            const existingIndex = prevItems.findIndex(
                (item) => item.productId === newItem.productId && item.variantId === newItem.variantId
            )

            if (existingIndex !== -1) {
                const updatedItems = [...prevItems]
                const additionalQuantity = newItem.quantity || DEFAULT_ITEM_QUANTITY
                const safeQuantity = toSafeQuantity(
                    updatedItems[existingIndex].quantity + additionalQuantity,
                    updatedItems[existingIndex].stock
                )

                updatedItems[existingIndex] = {
                    ...updatedItems[existingIndex],
                    quantity: safeQuantity
                }

                return updatedItems
            }

            const nextQuantity = toSafeQuantity(newItem.quantity || DEFAULT_ITEM_QUANTITY, newItem.stock)
            return [...prevItems, { ...newItem, quantity: nextQuantity }]
        })

        setIsOpen(true)
    }

    const removeItem = (productId: string, variantId?: string) => {
        setItems((prevItems) => prevItems.filter((item) => !(item.productId === productId && item.variantId === variantId)))
    }

    const updateQuantity = (productId: string, quantity: number, variantId?: string) => {
        setItems((prevItems) =>
            prevItems.map((item) => {
                if (item.productId === productId && item.variantId === variantId) {
                    return {
                        ...item,
                        quantity: toSafeQuantity(quantity, item.stock)
                    }
                }

                return item
            })
        )
    }

    const clearCart = () => {
        setItems([])

        if (typeof window !== 'undefined') {
            localStorage.removeItem(storageKey)
        }
    }

    const getTotal = () => items.reduce((total, item) => total + item.price * item.quantity, 0)

    const getItemCount = () => items.reduce((count, item) => count + item.quantity, 0)

    const value: CartContextType = {
        items,
        storeSlug,
        isOpen,
        setIsOpen,
        addItem,
        removeItem,
        updateQuantity,
        clearCart,
        getTotal,
        getItemCount
    }

    return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}
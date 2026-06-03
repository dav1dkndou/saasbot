'use client'

import { useRouter } from 'next/navigation'
import { useCart } from '@/contexts/cart'

interface AddToCartButtonProps {
    product: {
        id: string
        name: string
        image_url: string
        has_variants: boolean
    }
    selectedVariant?: {
        id: string
        name: string
    } | null
    price: number
    quantity: number
    stock: number
    storeSlug: string
    className?: string
    variant?: 'primary' | 'mobile'
}

export default function AddToCartButton({
    product,
    selectedVariant,
    price,
    quantity,
    stock,
    storeSlug,
    className = '',
    variant = 'primary'
}: AddToCartButtonProps) {
    const { addItem } = useCart()
    const router = useRouter()
    const isOutOfStock = stock <= 0

    const handleAddToCart = () => {
        if (isOutOfStock) {
            alert('Stok produk habis')
            return
        }

        if (product.has_variants && !selectedVariant) {
            alert('Pilih variasi terlebih dahulu')
            return
        }

        addItem({
            productId: product.id,
            productName: product.name,
            productImage: product.image_url,
            variantId: selectedVariant?.id,
            variantName: selectedVariant?.name,
            price: price,
            quantity: quantity,
            stock: stock
        })

        router.push(`/store/${storeSlug}/cart`)
    }

    const baseStyles = variant === 'primary'
        ? 'w-full py-3.5 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold text-sm uppercase tracking-wide shadow-lg shadow-blue-500/25 transition-all flex items-center justify-center gap-2'
        : 'w-full mt-3 py-3 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold text-sm uppercase tracking-wide shadow-lg shadow-blue-500/25 transition-all flex items-center justify-center gap-2'

    return (
        <button
            onClick={handleAddToCart}
            disabled={isOutOfStock}
            className={`${baseStyles} ${className}`}
        >
            <span className="material-icons-outlined text-base">add_shopping_cart</span>
            {isOutOfStock ? 'Stok Habis' : 'Tambah ke Keranjang'}
        </button>
    )
}

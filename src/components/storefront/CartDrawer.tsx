'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useCart } from '@/contexts/cart'
import { X, Plus, Minus, Trash2, ShoppingCart, ShoppingBag, MessageCircle } from 'lucide-react'

interface CartDrawerProps {
    telegramLink?: string
}

export default function CartDrawer({ telegramLink }: CartDrawerProps) {
    const { items, isOpen, setIsOpen, removeItem, updateQuantity, getTotal, getItemCount, storeSlug, clearCart } = useCart()

    const formatPrice = (price: number) => {
        return new Intl.NumberFormat('id-ID', {
            style: 'currency',
            currency: 'IDR',
            minimumFractionDigits: 0,
        }).format(price)
    }

    if (!isOpen) return null

    return (
        <>
            <div
                className="fixed inset-0 bg-black/50 z-40 transition-opacity"
                onClick={() => setIsOpen(false)}
            />

            <div className="fixed top-0 right-0 h-full w-full max-w-md bg-white dark:bg-slate-900 shadow-2xl z-50 flex flex-col animate-slide-in-right">
                <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-slate-700">
                    <div className="flex items-center gap-2">
                        <ShoppingCart className="w-5 h-5 text-blue-600" />
                        <h2 className="text-lg font-bold text-gray-900 dark:text-white">
                            Keranjang
                        </h2>
                        <span className="px-2 py-0.5 bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 text-xs font-semibold rounded-full">
                            {getItemCount()} item
                        </span>
                    </div>
                    <button
                        onClick={() => setIsOpen(false)}
                        className="p-2 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                    >
                        <X className="w-5 h-5 text-gray-500 dark:text-gray-400" />
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto p-4">
                    {items.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-full text-center py-12">
                            <ShoppingBag className="w-16 h-16 text-gray-300 dark:text-gray-600 mb-4" />
                            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
                                Keranjang Kosong
                            </h3>
                            <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">
                                Belum ada produk di keranjang Anda
                            </p>
                            <button
                                onClick={() => setIsOpen(false)}
                                className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium transition-colors"
                            >
                                Lanjut Belanja
                            </button>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            {items.map((item) => (
                                <div
                                    key={`${item.productId}-${item.variantId || 'no-variant'}`}
                                    className="flex gap-3 p-3 bg-gray-50 dark:bg-slate-800 rounded-xl"
                                >
                                    <div className="w-20 h-20 flex-shrink-0 bg-gray-200 dark:bg-slate-700 rounded-lg overflow-hidden">
                                        {item.productImage ? (
                                            <Image
                                                src={item.productImage}
                                                alt={item.productName}
                                                width={80}
                                                height={80}
                                                unoptimized
                                                className="w-full h-full object-cover"
                                            />
                                        ) : (
                                            <div className="w-full h-full flex items-center justify-center">
                                                <ShoppingBag className="w-8 h-8 text-gray-400 dark:text-gray-500" />
                                            </div>
                                        )}
                                    </div>

                                    <div className="flex-1 min-w-0">
                                        <h4 className="font-semibold text-gray-900 dark:text-white text-sm truncate">
                                            {item.productName}
                                        </h4>
                                        {item.variantName && (
                                            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                                                {item.variantName}
                                            </p>
                                        )}
                                        <p className="text-blue-600 font-bold mt-1">
                                            {formatPrice(item.price)}
                                        </p>

                                        <div className="flex items-center justify-between mt-2">
                                            <div className="flex items-center gap-2">
                                                <button
                                                    onClick={() => updateQuantity(item.productId, item.quantity - 1, item.variantId)}
                                                    disabled={item.quantity <= 1}
                                                    className="w-7 h-7 flex items-center justify-center rounded-lg bg-gray-200 dark:bg-slate-700 hover:bg-gray-300 dark:hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                                                >
                                                    <Minus className="w-3 h-3 text-gray-600 dark:text-gray-300" />
                                                </button>
                                                <span className="w-8 text-center text-sm font-semibold text-gray-900 dark:text-white">
                                                    {item.quantity}
                                                </span>
                                                <button
                                                    onClick={() => updateQuantity(item.productId, item.quantity + 1, item.variantId)}
                                                    disabled={item.quantity >= item.stock}
                                                    className="w-7 h-7 flex items-center justify-center rounded-lg bg-gray-200 dark:bg-slate-700 hover:bg-gray-300 dark:hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                                                >
                                                    <Plus className="w-3 h-3 text-gray-600 dark:text-gray-300" />
                                                </button>
                                            </div>
                                            <button
                                                onClick={() => removeItem(item.productId, item.variantId)}
                                                className="p-1.5 hover:bg-red-100 dark:hover:bg-red-900/30 rounded-lg transition-colors"
                                            >
                                                <Trash2 className="w-4 h-4 text-red-500" />
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {items.length > 0 && (
                    <div className="border-t border-gray-200 dark:border-slate-700 p-4 space-y-4">
                        <button
                            onClick={clearCart}
                            className="text-sm text-gray-500 dark:text-gray-400 hover:text-red-500 transition-colors"
                        >
                            Kosongkan Keranjang
                        </button>

                        <div className="flex items-center justify-between py-3 border-t border-gray-200 dark:border-slate-700">
                            <span className="text-gray-600 dark:text-gray-400">Total</span>
                            <span className="text-xl font-bold text-blue-600">
                                {formatPrice(getTotal())}
                            </span>
                        </div>

                        <div className="space-y-3">
                            <Link
                                href={`/store/${storeSlug}/checkout`}
                                onClick={() => setIsOpen(false)}
                                className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold text-sm uppercase tracking-wide shadow-lg shadow-blue-500/25 transition-all flex items-center justify-center gap-2"
                            >
                                <ShoppingCart className="w-4 h-4" />
                                Checkout
                            </Link>

                            {telegramLink && (
                                <a
                                    href={telegramLink}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="w-full py-3 px-4 bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 text-gray-700 dark:text-gray-300 rounded-lg font-medium text-sm transition-all flex items-center justify-center gap-2"
                                >
                                    <MessageCircle className="w-4 h-4" />
                                    Pesan via Telegram
                                </a>
                            )}
                        </div>
                    </div>
                )}
            </div>

            <style jsx global>{`
        @keyframes slide-in-right {
          from {
            transform: translateX(100%);
          }
          to {
            transform: translateX(0);
          }
        }
        .animate-slide-in-right {
          animation: slide-in-right 0.3s ease-out;
        }
      `}</style>
        </>
    )
}

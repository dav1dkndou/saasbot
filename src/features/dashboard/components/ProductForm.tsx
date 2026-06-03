'use client'

import { useState, useEffect, useRef, useMemo } from 'react'
import { Modal } from './Modal'
import { Package, Tag, Bookmark } from 'lucide-react'
import { ProductImageUpload } from './ProductImageUpload'

type ProductStatus = 'active' | 'inactive' | 'out_of_stock'
type ProductType = 'physical' | 'digital'
type EditableNumber = number | ''

type ProductFormData = {
  store_id: string
  name: string
  category: string
  price: EditableNumber
  stock: EditableNumber
  image_url: string
  status: ProductStatus
  description: string
  sku: string
  product_type: ProductType
}

type CategoryOption = {
  value: string
  label: string
}

const CATEGORY_CUSTOM_VALUE = 'custom'

const createEmptyFormData = (storeId: string): ProductFormData => ({
  store_id: storeId,
  name: '',
  category: 'Streaming',
  price: '',
  stock: '',
  image_url: '',
  status: 'active',
  description: '',
  sku: '',
  product_type: 'digital',
})

const createFormDataFromProduct = (product: Product, storeId: string): ProductFormData => ({
  store_id: product.store_id || storeId,
  name: product.name || '',
  category: product.category || 'Streaming',
  price: product.price || '',
  stock: product.stock || '',
  image_url: product.image_url || '',
  status: product.status || 'active',
  description: product.description || '',
  sku: product.sku || '',
  product_type: product.product_type || 'digital',
})

const toNumberOrZero = (value: EditableNumber) => {
  if (value === '') {
    return 0
  }

  return typeof value === 'string' ? Number.parseInt(value, 10) : value
}

interface Product {
  id: string
  store_id: string
  name: string
  description: string | null
  price: number
  stock: number
  category: string | null
  image_url: string | null
  status: ProductStatus
  sku: string | null
  product_type: ProductType
  available_accounts: number
  metadata: Record<string, unknown>
  created_at: string
  updated_at: string
}

interface Store {
  id: string
  name: string
  description: string | null
  status: 'active' | 'inactive' | 'suspended'
}

interface ProductFormProps {
  isOpen: boolean
  onClose: () => void
  product?: Product | null
  stores: Store[]
  onSave: (product: Partial<Product>) => void
}

export function ProductForm({ isOpen, onClose, product, stores, onSave }: ProductFormProps) {
  const defaultStoreId = stores[0]?.id || ''

  const [formData, setFormData] = useState<ProductFormData>(() => {
    if (product) {
      return createFormDataFromProduct(product, defaultStoreId)
    }

    return createEmptyFormData(defaultStoreId)
  })

  const [customCategory, setCustomCategory] = useState('')
  const [showCustomCategory, setShowCustomCategory] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const submittingRef = useRef(false)

  const categories = useMemo<CategoryOption[]>(() => [
    { value: 'Streaming', label: 'Streaming' },
    { value: 'Music', label: 'Music' },
    { value: 'Gaming', label: 'Gaming' },
    { value: 'Software', label: 'Software' },
    { value: 'VPN', label: 'VPN' },
    { value: 'E-Wallet', label: 'E-Wallet' },
    { value: 'Voucher', label: 'Voucher' },
    { value: 'Gift Card', label: 'Gift Card' },
    { value: CATEGORY_CUSTOM_VALUE, label: 'Buat Kategori Sendiri' },
  ], [])

  useEffect(() => {
    if (product) {
      setFormData(createFormDataFromProduct(product, defaultStoreId))

      const isCustomCategory = !categories.some(cat => cat.value === product.category)
      if (isCustomCategory && product.category) {
        setShowCustomCategory(true)
        setCustomCategory(product.category)
      } else {
        setShowCustomCategory(false)
        setCustomCategory('')
      }
    } else {
      setFormData(createEmptyFormData(defaultStoreId))
      setCustomCategory('')
      setShowCustomCategory(false)
    }
  }, [categories, defaultStoreId, product])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (submittingRef.current || isSubmitting) return

    try {
      submittingRef.current = true
      setIsSubmitting(true)

      const submitData = {
        ...formData,
        price: toNumberOrZero(formData.price),
        stock: toNumberOrZero(formData.stock),
      }

      await onSave(submitData)
      onClose()

      if (!product) {
        setFormData(createEmptyFormData(defaultStoreId))
        setCustomCategory('')
        setShowCustomCategory(false)
      }
    } catch {
    } finally {
      setIsSubmitting(false)
      submittingRef.current = false
    }
  }

  const handleInputChange = <K extends keyof ProductFormData>(field: K, value: ProductFormData[K]) => {
    if (field === 'category') {
      if (value === CATEGORY_CUSTOM_VALUE) {
        setShowCustomCategory(true)
        setCustomCategory('')
      } else {
        setShowCustomCategory(false)
        setCustomCategory('')
      }
    }

    setFormData(prev => ({
      ...prev,
      [field]: value,
    }))
  }

  const handleCustomCategoryChange = (value: string) => {
    setCustomCategory(value)
    setFormData(prev => ({
      ...prev,
      category: value,
    }))
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={product ? `Edit Produk` : `Tambah Produk Baru`}
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-6">
        {!product && (
          <div>
            <label className="block text-white font-medium mb-2 text-sm sm:text-base">
              <Bookmark className="w-3 h-3 sm:w-4 sm:h-4 inline mr-2" />
              Pilih Store
            </label>
            <select
              value={formData.store_id}
              onChange={(e) => handleInputChange('store_id', e.target.value)}
              className="w-full bg-slate-700/50 border border-slate-600/50 rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 text-white text-sm sm:text-base focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500"
              title="Pilih store untuk produk"
              required
            >
              {stores.map(store => (
                <option key={store.id} value={store.id} className="bg-slate-800">
                  {store.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="block text-white font-medium mb-2 text-sm sm:text-base">
            <Package className="w-3 h-3 sm:w-4 sm:h-4 inline mr-2" />
            Nama Produk
          </label>
          <input
            type="text"
            value={formData.name}
            onChange={(e) => handleInputChange('name', e.target.value)}
            className="w-full bg-slate-700/50 border border-slate-600/50 rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 text-white placeholder-white/50 text-sm sm:text-base focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500"
            placeholder="Masukkan nama produk..."
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
          <div>
            <label className="block text-white font-medium mb-2 text-sm sm:text-base">
              <Tag className="w-3 h-3 sm:w-4 sm:h-4 inline mr-2" />
              Kategori
            </label>
            <select
              value={showCustomCategory ? CATEGORY_CUSTOM_VALUE : formData.category}
              onChange={(e) => handleInputChange('category', e.target.value)}
              className="w-full bg-slate-700/50 border border-slate-600/50 rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 text-white text-sm sm:text-base focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500"
              title="Pilih kategori produk"
            >
              {categories.map(cat => (
                <option key={cat.value} value={cat.value} className="bg-slate-800">
                  {cat.label}
                </option>
              ))}
            </select>

            {showCustomCategory && (
              <div className="mt-2 sm:mt-3">
                <input
                  type="text"
                  value={customCategory}
                  onChange={(e) => handleCustomCategoryChange(e.target.value)}
                  className="w-full bg-slate-700/50 border border-slate-600/50 rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 text-white placeholder-white/50 text-sm sm:text-base focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500"
                  placeholder="Masukkan nama kategori baru..."
                  required
                />
                <p className="text-gray-400 text-xs mt-1">
                  Buat kategori baru untuk produk Anda
                </p>
              </div>
            )}
          </div>

          <div>
            <label className="block text-white font-medium mb-2 text-sm sm:text-base">
              <Bookmark className="w-3 h-3 sm:w-4 sm:h-4 inline mr-2" />
              Status
            </label>
            <select
              value={formData.status}
              onChange={(e) => handleInputChange('status', e.target.value as ProductStatus)}
              className="w-full bg-slate-700/50 border border-slate-600/50 rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 text-white text-sm sm:text-base focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500"
              title="Pilih status produk"
            >
              <option value="active" className="bg-slate-800">Aktif</option>
              <option value="inactive" className="bg-slate-800">Nonaktif</option>
              <option value="out_of_stock" className="bg-slate-800">Stok Habis</option>
            </select>
          </div>
        </div>

        <input type="hidden" name="product_type" value="digital" />
        <div className="space-y-4">
          <label className="block text-white font-medium mb-2 text-sm sm:text-base">
            Gambar Produk
          </label>
          <ProductImageUpload
            currentImage={formData.image_url}
            onImageUpdate={(url) => handleInputChange('image_url', url)}
            disabled={isSubmitting}
          />
        </div>

        <div>
          <label className="block text-white font-medium mb-2 text-sm sm:text-base">
            Deskripsi Produk
          </label>
          <textarea
            value={formData.description}
            onChange={(e) => handleInputChange('description', e.target.value)}
            rows={3}
            className="w-full bg-slate-700/50 border border-slate-600/50 rounded-xl px-3 sm:px-4 py-2.5 sm:py-3 text-white placeholder-white/50 text-sm sm:text-base focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 resize-none sm:rows-4"
            placeholder="Deskripsi lengkap produk..."
          />
        </div>

        <div className="flex flex-col sm:flex-row gap-3 pt-3 sm:pt-4 border-t border-slate-600/50">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 px-4 sm:px-6 py-2.5 sm:py-3 bg-slate-600/50 hover:bg-slate-600/70 text-white rounded-xl transition-all duration-200 font-medium text-sm sm:text-base"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="flex-1 px-4 sm:px-6 py-2.5 sm:py-3 bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-400 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl transition-all duration-200 font-medium text-sm sm:text-base"
          >
            {isSubmitting ? (
              <div className="flex items-center justify-center gap-2">
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                {product ? 'Updating...' : 'Menyimpan...'}
              </div>
            ) : (
              product ? 'Update Produk' : 'Tambah Produk'
            )}
          </button>
        </div>
      </form>
    </Modal>
  )
}

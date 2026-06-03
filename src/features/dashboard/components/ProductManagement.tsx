'use client'

import Image from 'next/image'
import { Plus, Search, Filter, Edit, Eye, Trash2, MoreVertical } from 'lucide-react'
import { getAppLogo } from '@/lib/appLogos'

type ProductStatus = 'active' | 'low_stock' | 'inactive'

type ProductItem = {
  id: number
  name: string
  category: string
  price: string
  stock: string
  status: ProductStatus
  sales: number
  image: string
}

type StatusMeta = {
  badgeClassName: string
  label: string
}

const PRODUCTS: ProductItem[] = [
  {
    id: 1,
    name: 'Netflix Premium',
    category: 'Aplikasi Premium',
    price: 'Rp 65.000',
    stock: 'Unlimited',
    status: 'active',
    sales: 234,
    image: getAppLogo('netflix'),
  },
  {
    id: 2,
    name: 'Mobile Legends Diamond',
    category: 'Game',
    price: 'Rp 15.000',
    stock: 'Unlimited',
    status: 'active',
    sales: 456,
    image: getAppLogo('mobile_legends'),
  },
  {
    id: 3,
    name: 'DANA Top Up',
    category: 'E-Wallet',
    price: 'Rp 10.000',
    stock: 'Unlimited',
    status: 'active',
    sales: 789,
    image: getAppLogo('dana'),
  },
  {
    id: 4,
    name: 'Spotify Premium',
    category: 'Aplikasi Premium',
    price: 'Rp 55.000',
    stock: 'Limited',
    status: 'low_stock',
    sales: 123,
    image: getAppLogo('spotify'),
  },
  {
    id: 5,
    name: 'Free Fire Diamond',
    category: 'Game',
    price: 'Rp 12.000',
    stock: 'Out of Stock',
    status: 'inactive',
    sales: 67,
    image: getAppLogo('free_fire'),
  },
]

const STATUS_META: Record<ProductStatus, StatusMeta> = {
  active: {
    badgeClassName: 'bg-green-500/20 text-green-400 border-green-500/30',
    label: 'Aktif',
  },
  low_stock: {
    badgeClassName: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30',
    label: 'Stok Rendah',
  },
  inactive: {
    badgeClassName: 'bg-red-500/20 text-red-400 border-red-500/30',
    label: 'Tidak Aktif',
  },
}

const TABLE_HEADERS = ['Produk', 'Kategori', 'Harga', 'Stok', 'Status', 'Terjual', 'Aksi'] as const

const PAGINATION_ITEMS = ['1', '2', '3'] as const

export function ProductManagement() {
  const totalProducts = PRODUCTS.length

  return (
    <div className="bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-3xl p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h3 className="text-xl font-semibold text-white mb-2">Product Management</h3>
          <p className="text-white/70 text-sm">Kelola produk digital store Anda</p>
        </div>
        <button className="flex items-center gap-2 bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 text-white px-4 py-2 rounded-xl font-medium transition-all duration-300 shadow-lg hover:shadow-blue-500/25">
          <Plus className="w-4 h-4" />
          Tambah Produk
        </button>
      </div>

      <div className="flex items-center gap-4 mb-6">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-white/50 w-4 h-4" />
          <input
            type="text"
            placeholder="Cari produk..."
            className="w-full bg-slate-700/50 border border-slate-600/50 rounded-xl pl-10 pr-4 py-2 text-white placeholder-white/50 focus:outline-none focus:border-orange-500/50 transition-colors"
          />
        </div>
        <button className="flex items-center gap-2 bg-slate-700/50 border border-slate-600/50 hover:bg-slate-600/50 text-white/70 hover:text-white px-4 py-2 rounded-xl transition-all duration-300">
          <Filter className="w-4 h-4" />
          Filter
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-slate-700/50">
              {TABLE_HEADERS.map((header, index) => (
                <th
                  key={`${header}-${index}`}
                  className={`text-white/70 font-medium py-3 px-2 ${index === TABLE_HEADERS.length - 1 ? 'text-right' : 'text-left'}`}
                >
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PRODUCTS.map((product) => {
              const statusMeta = STATUS_META[product.status]

              return (
                <tr key={product.id} className="border-b border-slate-700/30 hover:bg-slate-700/20 transition-colors">
                  <td className="py-4 px-2">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-gradient-to-br from-slate-600 to-slate-700 rounded-xl flex items-center justify-center">
                        <Image src={product.image} alt={product.name} width={24} height={24} className="object-contain" />
                      </div>
                      <div>
                        <div className="text-white font-medium">{product.name}</div>
                        <div className="text-white/50 text-sm">ID: {product.id}</div>
                      </div>
                    </div>
                  </td>
                  <td className="py-4 px-2">
                    <span className="text-white/70">{product.category}</span>
                  </td>
                  <td className="py-4 px-2">
                    <span className="text-white font-medium">{product.price}</span>
                  </td>
                  <td className="py-4 px-2">
                    <span className="text-white/70">{product.stock}</span>
                  </td>
                  <td className="py-4 px-2">
                    <span className={`px-3 py-1 rounded-full text-xs font-medium border ${statusMeta.badgeClassName}`}>
                      {statusMeta.label}
                    </span>
                  </td>
                  <td className="py-4 px-2">
                    <span className="text-white/70">{product.sales}</span>
                  </td>
                  <td className="py-4 px-2">
                    <div className="flex items-center justify-end gap-2">
                      <button title="Lihat Detail" className="p-2 text-white/50 hover:text-white hover:bg-slate-600/50 rounded-lg transition-all duration-200">
                        <Eye className="w-4 h-4" />
                      </button>
                      <button title="Edit Produk" className="p-2 text-white/50 hover:text-white hover:bg-slate-600/50 rounded-lg transition-all duration-200">
                        <Edit className="w-4 h-4" />
                      </button>
                      <button title="Hapus Produk" className="p-2 text-white/50 hover:text-red-400 hover:bg-red-500/20 rounded-lg transition-all duration-200">
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <button title="Opsi Lainnya" className="p-2 text-white/50 hover:text-white hover:bg-slate-600/50 rounded-lg transition-all duration-200">
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between mt-6 pt-4 border-t border-slate-700/50">
        <div className="text-white/50 text-sm">
          Menampilkan 1-{totalProducts} dari 156 produk
        </div>
        <div className="flex items-center gap-2">
          <button className="px-3 py-1 text-white/50 hover:text-white hover:bg-slate-600/50 rounded-lg transition-all duration-200">
            Previous
          </button>
          {PAGINATION_ITEMS.map((item) => (
            <button
              key={item}
              className={item === '1'
                ? 'px-3 py-1 bg-orange-500 text-white rounded-lg'
                : 'px-3 py-1 text-white/50 hover:text-white hover:bg-slate-600/50 rounded-lg transition-all duration-200'}
            >
              {item}
            </button>
          ))}
          <button className="px-3 py-1 text-white/50 hover:text-white hover:bg-slate-600/50 rounded-lg transition-all duration-200">
            Next
          </button>
        </div>
      </div>
    </div>
  )
}

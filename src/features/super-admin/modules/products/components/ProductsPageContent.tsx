import { SuperAdminGuard } from '@/features/super-admin'
import { Product, ProductsFilter } from '../api/fetchServerProducts'

const DEFAULT_PAGE_SIZE = 25
const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const

function toSearchParamRecord(searchParams: ProductsFilter): Record<string, string> {
  const entries = Object.entries(searchParams).flatMap(([key, value]) => {
    if (value === undefined || value === null || value === '') {
      return []
    }

    return [[key, String(value)]]
  })

  return Object.fromEntries(entries)
}

function buildQueryString(searchParams: ProductsFilter, key: string, value: string): string {
  const nextParams = new URLSearchParams(toSearchParamRecord(searchParams))

  if (value) {
    nextParams.set(key, value)
  } else {
    nextParams.delete(key)
  }

  return `?${nextParams.toString()}`
}

interface ProductsPageContentProps {
  products: Product[]
  total: number
  page: number
  size: number
  searchParams: ProductsFilter
}

export function ProductsPageContent({ products, total, page, size, searchParams }: ProductsPageContentProps) {
  const currentSize = size ?? DEFAULT_PAGE_SIZE
  const currentPage = page || 1
  const totalPages = Math.max(1, Math.ceil(total / currentSize))

  return (
    <SuperAdminGuard>
      <div className="space-y-8">
        <h1 className="text-2xl font-bold text-white">Products</h1>

        <form method="GET" className="flex flex-wrap gap-2 text-sm items-center">
          <input name="category" placeholder="Category" defaultValue={searchParams.category || ''} className="rounded bg-slate-900/70 border border-slate-700 px-2 py-1 text-white" />
          <label className="sr-only" htmlFor="typeSel">Type</label>
          <select id="typeSel" name="type" title="Type" defaultValue={searchParams.type || 'all'} className="rounded bg-slate-900/70 border border-slate-700 px-2 py-1 text-white">
            <option value="all">All Types</option>
            <option value="digital">digital</option>
            <option value="physical">physical</option>
          </select>
          <label className="sr-only" htmlFor="stockSel">Stock</label>
          <select id="stockSel" name="stock" title="Stock" defaultValue={searchParams.stock || 'all'} className="rounded bg-slate-900/70 border border-slate-700 px-2 py-1 text-white">
            <option value="all">All Products</option>
            <option value="low">Low Stock Only</option>
            <option value="out">Out of Stock</option>
          </select>
          <button type="submit" className="px-3 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white">Filter</button>
        </form>

        <div className="rounded-2xl p-4 bg-slate-800/60 border border-slate-700/40">
          <table className="min-w-full text-sm text-white">
            <thead>
              <tr className="text-white/70">
                <th className="text-left py-2">Name</th>
                <th className="text-left py-2">Category</th>
                <th className="text-left py-2">Type</th>
                <th className="text-left py-2">Stock</th>
                <th className="text-left py-2">Available</th>
                <th className="text-left py-2">Price</th>
                <th className="text-left py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.id} className="border-t border-white/10">
                  <td className="py-2">{p.name}</td>
                  <td className="py-2">{p.category || '-'}</td>
                  <td className="py-2">{p.product_type}</td>
                  <td className="py-2">{p.product_type === 'digital' ? '-' : p.stock}</td>
                  <td className="py-2">{p.product_type === 'digital' ? (p.available_accounts || 0) : '-'}</td>
                  <td className="py-2">Rp {Number(p.price).toLocaleString('id-ID')}</td>
                  <td className="py-2">{p.status}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex items-center gap-2 mt-4 text-white/80 text-sm">
            <span>Page {currentPage} / {totalPages}</span>
            <a
              className={`px-2 py-1 rounded bg-slate-700 ${currentPage <= 1 ? 'opacity-50 pointer-events-none' : ''}`}
              href={buildQueryString(searchParams, 'page', String(Math.max(1, currentPage - 1)))}
            >
              Prev
            </a>
            <a
              className={`px-2 py-1 rounded bg-slate-700 ${currentPage >= totalPages ? 'opacity-50 pointer-events-none' : ''}`}
              href={buildQueryString(searchParams, 'page', String(Math.min(totalPages, currentPage + 1)))}
            >
              Next
            </a>
            <div className="ml-auto flex items-center gap-2">
              <span className="text-white/70 text-sm">Per page:</span>
              {PAGE_SIZE_OPTIONS.map(pageSize => (
                <a
                  key={pageSize}
                  href={buildQueryString(searchParams, 'size', String(pageSize))}
                  className={`px-2 py-1 rounded text-sm ${currentSize === pageSize ? 'bg-blue-600 text-white' : 'bg-slate-700 text-white/70 hover:bg-slate-600'}`}
                >
                  {pageSize}
                </a>
              ))}
            </div>
          </div>
        </div>
      </div>
    </SuperAdminGuard>
  )
}

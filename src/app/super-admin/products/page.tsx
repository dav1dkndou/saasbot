import { fetchServerProducts, ProductsPageContent, ProductsFilter } from '@/features/super-admin/modules/products'

export const dynamic = 'auto'
export const revalidate = 120

export default async function ProductsPage({ searchParams }: { searchParams: Promise<ProductsFilter> }) {
  const resolvedSearchParams = await searchParams
  const { products, total, page, size } = await fetchServerProducts(resolvedSearchParams)
  
  return (
    <ProductsPageContent 
      products={products} 
      total={total} 
      page={page} 
      size={size} 
      searchParams={resolvedSearchParams} 
    />
  )
}



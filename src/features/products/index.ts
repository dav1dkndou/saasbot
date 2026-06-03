export type { Product, ProductFilters, ProductListResult } from '@/services/products';
export { useUploadProductImage } from './hooks/useUploadProductImage';

export {
  useCategories,
  useCreateProduct,
  useDeleteProduct,
  useProducts,
  useProductStats,
  useStores,
  useToggleProductStatus,
  useUpdateProduct,
} from './hooks/useProducts';

export type {
  CreateProductParams,
  ProductFilters as DashboardProductFilters,
  Product as DashboardProduct,
  ProductStats,
  ProductStatus,
  ProductType,
  Store,
  StoreStatus,
  ToggleProductStatusParams,
  UpdateProductParams,
} from './types';

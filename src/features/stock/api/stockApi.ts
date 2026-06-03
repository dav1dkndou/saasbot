import { apiInstance } from '@/lib/axios';
import type {
  BulkStatusParams,
  BulkStatusResponse,
  DeleteStockResponse,
  GetStockResponse,
  GetStockParams,
  ImportStockParams,
  ImportStockResponse,
  UpdateStockResponse,
  UpdateStockParams,
} from '../types';

type SuccessResponse = {
  success: boolean;
  error?: string;
};

const STOCK_ENDPOINT = '/api/stock';
const BULK_STATUS_ENDPOINT = '/api/stock/bulk-status';

function ensureSuccess<T extends SuccessResponse>(data: T): T {
  if (!data.success && data.error) {
    throw new Error(data.error);
  }

  return data;
}

function appendSearchParam(
  searchParams: URLSearchParams,
  key: string,
  value: string | number | null | undefined,
  skipValue?: string
): void {
  if (value === undefined || value === null || value === '') {
    return;
  }

  const normalizedValue = String(value);
  if (skipValue && normalizedValue === skipValue) {
    return;
  }

  searchParams.append(key, normalizedValue);
}

function buildGetStockQuery(params: GetStockParams): URLSearchParams {
  const searchParams = new URLSearchParams();

  appendSearchParam(searchParams, 'page', params.page);
  appendSearchParam(searchParams, 'limit', params.limit);
  appendSearchParam(searchParams, 'store_id', params.store_id, 'all');
  appendSearchParam(searchParams, 'product_id', params.product_id, 'all');
  appendSearchParam(searchParams, 'variant_id', params.variant_id, 'all');
  appendSearchParam(searchParams, 'status', params.status, 'all');
  appendSearchParam(searchParams, 'search', params.search);
  appendSearchParam(searchParams, 'sort_by', params.sort_by);
  appendSearchParam(searchParams, 'sort_order', params.sort_order);
  appendSearchParam(searchParams, '_t', Date.now());

  return searchParams;
}

export async function getStock(params: GetStockParams): Promise<GetStockResponse> {
  const searchParams = buildGetStockQuery(params);
  const { data } = await apiInstance.get<GetStockResponse>(`${STOCK_ENDPOINT}?${searchParams.toString()}`);

  return ensureSuccess(data);
}

export async function importStock(params: ImportStockParams): Promise<ImportStockResponse> {
  const { data } = await apiInstance.post<ImportStockResponse>(STOCK_ENDPOINT, params);

  return ensureSuccess(data);
}

export async function updateStock(params: UpdateStockParams): Promise<UpdateStockResponse> {
  const { id, ...body } = params;
  const { data } = await apiInstance.patch<UpdateStockResponse>(`${STOCK_ENDPOINT}/${id}`, body);

  return ensureSuccess(data);
}

export async function deleteStock(id: string): Promise<DeleteStockResponse> {
  const searchParams = new URLSearchParams({ id });
  const { data } = await apiInstance.delete<DeleteStockResponse>(`${STOCK_ENDPOINT}?${searchParams.toString()}`);

  return ensureSuccess(data);
}

export async function deleteStockBulk(ids: string[]): Promise<DeleteStockResponse> {
  const searchParams = new URLSearchParams({ ids: ids.join(',') });
  const { data } = await apiInstance.delete<DeleteStockResponse>(`${STOCK_ENDPOINT}?${searchParams.toString()}`);

  return ensureSuccess(data);
}

export async function updateStockBulkStatus(params: BulkStatusParams): Promise<BulkStatusResponse> {
  const { data } = await apiInstance.post<BulkStatusResponse>(BULK_STATUS_ENDPOINT, params);

  return ensureSuccess(data);
}

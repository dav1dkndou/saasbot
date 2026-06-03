import { apiInstance } from '@/lib/axios';
import type { StoreData } from '../types';

const STOREFRONT_ENDPOINT = '/api/storefront';
const REQUEST_HEADERS = {
  'Cache-Control': 'no-cache'
} as const;

function normalizeSlug(slug: string): string {
  const normalizedSlug = slug.trim();
  if (!normalizedSlug) {
    throw new Error('slug is required');
  }

  return normalizedSlug;
}

export async function fetchStore(slug: string): Promise<StoreData> {
  const normalizedSlug = normalizeSlug(slug);
  const url = `${STOREFRONT_ENDPOINT}/${encodeURIComponent(normalizedSlug)}`;
  const response = await apiInstance.get<StoreData>(url, {
    headers: REQUEST_HEADERS
  });

  return response.data;
}

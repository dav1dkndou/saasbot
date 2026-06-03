import { apiInstance } from '@/lib/axios';
import type { PaymentMethod } from '../types';

const STOREFRONT_PAYMENT_METHODS_ENDPOINT = '/api/storefront/payment-methods';
const REQUEST_HEADERS = {
  'Cache-Control': 'no-cache'
} as const;

export async function fetchStorefront(): Promise<PaymentMethod[]> {
  const response = await apiInstance.get<PaymentMethod[]>(STOREFRONT_PAYMENT_METHODS_ENDPOINT, {
    headers: REQUEST_HEADERS
  });

  return response.data;
}

import { apiInstance } from '@/lib/axios';
import type { BankAccountData, BankAccountStatusResponse } from '../types';

const BANK_ACCOUNT_STATUS_ENDPOINT = '/api/bank-account/status';
const NO_CACHE_HEADER = { 'Cache-Control': 'no-cache' };
const BANK_ACCOUNT_FALLBACK_ERROR = 'Gagal memuat status rekening bank';

const normalizeBankAccountStatus = (
  payload: BankAccountStatusResponse | BankAccountData,
): BankAccountData => {
  if ('success' in payload) {
    if (!payload.success) {
      throw new Error(payload.error || BANK_ACCOUNT_FALLBACK_ERROR);
    }

    if (payload.data) {
      return payload.data;
    }
  }

  return payload as BankAccountData;
};

export async function fetchBankAccountStatus(): Promise<BankAccountData> {
  const response = await apiInstance.get<BankAccountStatusResponse | BankAccountData>(
    BANK_ACCOUNT_STATUS_ENDPOINT,
    {
      headers: NO_CACHE_HEADER,
    },
  );

  return normalizeBankAccountStatus(response.data);
}

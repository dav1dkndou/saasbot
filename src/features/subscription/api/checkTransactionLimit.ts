import { apiInstance } from '@/lib/axios';
import { TransactionCheckParams, TransactionCheckResult } from '../types';

const TRANSACTION_LIMITS_ENDPOINT = '/api/subscription/transaction-limits';

interface TransactionCheckApiResponse extends TransactionCheckResult {
  error?: string;
}

export async function checkTransactionLimit(
  params: TransactionCheckParams
): Promise<TransactionCheckResult> {
  const { data } = await apiInstance.post<TransactionCheckApiResponse>(
    TRANSACTION_LIMITS_ENDPOINT,
    {
      user_id: params.userId,
      action: params.action
    }
  );

  if (data.error) {
    throw new Error(data.error);
  }

  return data;
}

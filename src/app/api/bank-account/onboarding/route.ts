import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase';
import { bankAccountService } from '@/services/bank-accounts';
import { withErrorHandler, errorResponse, parseBody, validateRequired, AuthenticationError } from '@/features/common';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type OnboardingBody = {
  bankName: string;
  accountNumber: string;
  accountName: string;
};

type BankStatusData = Awaited<ReturnType<typeof bankAccountService.checkOnboardingStatus>>;

type BankStatusCacheStore = {
  data: Map<string, { value: BankStatusData; expiresAt: number }>;
  inFlight: Map<string, Promise<BankStatusData>>;
};

declare global {
  var __bankAccountStatusCacheStore: BankStatusCacheStore | undefined;
}

function getStatusCacheStore(): BankStatusCacheStore {
  if (!globalThis.__bankAccountStatusCacheStore) {
    globalThis.__bankAccountStatusCacheStore = {
      data: new Map<string, { value: BankStatusData; expiresAt: number }>(),
      inFlight: new Map<string, Promise<BankStatusData>>()
    };
  }

  return globalThis.__bankAccountStatusCacheStore;
}

function invalidateStatusCache(userId: string): void {
  const store = getStatusCacheStore();
  store.data.delete(userId);
  store.inFlight.delete(userId);
}

async function getAuthenticatedUserId(): Promise<string> {
  const supabase = await createServerSupabase();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) {
    throw new AuthenticationError('Unauthorized');
  }

  return user.id;
}

function toServicePayload(body: OnboardingBody) {
  return {
    bank_name: body.bankName,
    account_number: body.accountNumber,
    account_name: body.accountName
  };
}

export const POST = withErrorHandler(async (request: NextRequest) => {
  const userId = await getAuthenticatedUserId();

  const body = await parseBody<OnboardingBody>(request);
  validateRequired(body, ['bankName', 'accountNumber', 'accountName']);

  const result = await bankAccountService.saveOnboarding(userId, toServicePayload(body));

  if (!result.success) {
    return errorResponse(result.error || 'Gagal menyimpan data rekening', 400);
  }

  invalidateStatusCache(userId);

  return NextResponse.json({ success: true, message: 'Data rekening berhasil disimpan' });
});

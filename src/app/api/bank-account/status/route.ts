import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase';
import { bankAccountService } from '@/services/bank-accounts';
import { withErrorHandler, AuthenticationError } from '@/features/common';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type BankStatusData = Awaited<ReturnType<typeof bankAccountService.checkOnboardingStatus>>;

type BankStatusCacheStore = {
  data: Map<string, { value: BankStatusData; expiresAt: number }>;
  inFlight: Map<string, Promise<BankStatusData>>;
};

const STATUS_CACHE_TTL_MS = 20_000;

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

function nowMs(): number {
  return Date.now();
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

async function getStatusCached(userId: string): Promise<BankStatusData> {
  const store = getStatusCacheStore();
  const ts = nowMs();
  const cached = store.data.get(userId);

  if (cached && cached.expiresAt > ts) {
    return cached.value;
  }

  const inFlight = store.inFlight.get(userId);
  if (inFlight) {
    return inFlight;
  }

  const request = bankAccountService
    .checkOnboardingStatus(userId)
    .then((value) => {
      store.data.set(userId, { value, expiresAt: nowMs() + STATUS_CACHE_TTL_MS });
      return value;
    })
    .finally(() => {
      store.inFlight.delete(userId);
    });

  store.inFlight.set(userId, request);
  return request;
}

export const GET = withErrorHandler(async (_request: NextRequest) => {
  const userId = await getAuthenticatedUserId();
  const data = await getStatusCached(userId);

  return NextResponse.json({
    success: true,
    data
  });
});

import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase';
import { bankAccountService } from '@/services/bank-accounts';
import { withErrorHandler, errorResponse, parseBody, validateRequired, AuthenticationError } from '@/features/common';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type AddBankAccountBody = {
  bank_name: string;
  account_number: string;
  account_name: string;
};

type UpdateBankAccountBody = {
  account_id: string;
  action: 'set_primary' | 'remove';
};

type BankAccountsList = Awaited<ReturnType<typeof bankAccountService.getBankAccounts>>;
type BankAccountsMutationResult =
  | Awaited<ReturnType<typeof bankAccountService.setPrimaryAccount>>
  | Awaited<ReturnType<typeof bankAccountService.removeAccount>>;

const BANK_ACCOUNTS_CACHE_TTL_MS = 20_000;

const bankAccountsCache = new Map<string, { value: BankAccountsList; expiresAt: number }>();
const bankAccountsInFlight = new Map<string, Promise<BankAccountsList>>();

function nowMs(): number {
  return Date.now();
}

function invalidateBankAccountsCache(userId: string): void {
  bankAccountsCache.delete(userId);
  bankAccountsInFlight.delete(userId);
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

async function getBankAccountsCached(userId: string): Promise<BankAccountsList> {
  const ts = nowMs();
  const cached = bankAccountsCache.get(userId);
  if (cached && cached.expiresAt > ts) {
    return cached.value;
  }

  const inFlight = bankAccountsInFlight.get(userId);
  if (inFlight) {
    return inFlight;
  }

  const request = bankAccountService
    .getBankAccounts(userId)
    .then((value) => {
      bankAccountsCache.set(userId, { value, expiresAt: nowMs() + BANK_ACCOUNTS_CACHE_TTL_MS });
      return value;
    })
    .finally(() => {
      bankAccountsInFlight.delete(userId);
    });

  bankAccountsInFlight.set(userId, request);
  return request;
}

export const GET = withErrorHandler(async (_request: NextRequest) => {
  const userId = await getAuthenticatedUserId();
  const accounts = await getBankAccountsCached(userId);

  return NextResponse.json({
    success: true,
    accounts
  });
});

export const POST = withErrorHandler(async (request: NextRequest) => {
  const userId = await getAuthenticatedUserId();

  const body = await parseBody<AddBankAccountBody>(request);
  validateRequired(body, ['bank_name', 'account_number', 'account_name']);

  const result = await bankAccountService.addBankAccount(userId, {
    bank_name: body.bank_name,
    account_number: body.account_number,
    account_name: body.account_name
  });

  if (!result.success) {
    return errorResponse(result.error || 'Failed to add bank account', 400);
  }

  invalidateBankAccountsCache(userId);

  return NextResponse.json({
    success: true,
    account_id: result.account_id,
    message: 'Rekening bank berhasil ditambahkan'
  });
});

export const PUT = withErrorHandler(async (request: NextRequest) => {
  const userId = await getAuthenticatedUserId();

  const body = await parseBody<UpdateBankAccountBody>(request);
  validateRequired(body, ['account_id', 'action']);

  let result: BankAccountsMutationResult;

  if (body.action === 'set_primary') {
    result = await bankAccountService.setPrimaryAccount(userId, body.account_id);
  } else if (body.action === 'remove') {
    result = await bankAccountService.removeAccount(userId, body.account_id);
  } else {
    return errorResponse('Invalid action', 400);
  }

  if (!result.success) {
    return errorResponse(result.error || 'Failed to perform action', 400);
  }

  invalidateBankAccountsCache(userId);

  const actionMessages: Record<UpdateBankAccountBody['action'], string> = {
    set_primary: 'Rekening berhasil diset sebagai primary',
    remove: 'Rekening berhasil dihapus'
  };

  return NextResponse.json({
    success: true,
    message: actionMessages[body.action]
  });
});

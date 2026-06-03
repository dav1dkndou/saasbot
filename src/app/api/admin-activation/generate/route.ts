import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase';
import { adminActivationService } from '@/services/admin-activation';
import { withErrorHandler, errorResponse, parseBody, validateRequired, AuthenticationError } from '@/features/common';
import type { GenerateCodeParams } from '@/services/admin-activation';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type ActivationApiInfo = {
  message: string;
  usage: string;
};

const API_INFO_TTL_MS = 60_000;

let apiInfoCache: { data: ActivationApiInfo; expiresAt: number } | null = null;
let apiInfoInFlight: Promise<ActivationApiInfo> | null = null;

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

function validateGenerateCodeRequest(body: GenerateCodeParams): void {
  validateRequired(body, ['bot_id', 'bot_token', 'config']);

  if (!body.config?.adminTelegramId || !body.config?.adminName) {
    throw new Error('Admin Telegram ID and name are required');
  }
}

async function getActivationApiInfo(): Promise<ActivationApiInfo> {
  const cached = apiInfoCache;
  const ts = nowMs();

  if (cached && cached.expiresAt > ts) {
    return cached.data;
  }

  if (apiInfoInFlight) {
    return apiInfoInFlight;
  }

  apiInfoInFlight = Promise.resolve({
    message: 'Admin Activation Code Generator API',
    usage: 'POST with bot_id, bot_token, and config'
  })
    .then((data) => {
      apiInfoCache = {
        data,
        expiresAt: nowMs() + API_INFO_TTL_MS
      };
      return data;
    })
    .finally(() => {
      apiInfoInFlight = null;
    });

  return apiInfoInFlight;
}

export const POST = withErrorHandler(async (request: NextRequest) => {
  const userId = await getAuthenticatedUserId();

  const body = await parseBody<GenerateCodeParams>(request);
  try {
    validateGenerateCodeRequest(body);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid request body';
    return errorResponse(message, 400);
  }

  const result = await adminActivationService.generateActivationCode(
    {
      bot_id: body.bot_id,
      bot_token: body.bot_token,
      config: body.config
    },
    userId
  );

  if (!result.success) {
    return errorResponse(result.error || 'Failed to generate activation code', 400);
  }

  return NextResponse.json(result);
});

export const GET = withErrorHandler(async (_request: NextRequest) => {
  const payload = await getActivationApiInfo();
  return NextResponse.json(payload);
});

import { NextRequest, NextResponse } from 'next/server';
import { adminActivationService } from '@/services/admin-activation';
import { withErrorHandler, errorResponse, parseBody, validateRequired } from '@/features/common';
import type { ValidateCodeParams } from '@/services/admin-activation';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type ValidateApiInfo = {
  message: string;
  usage: string;
};

const API_INFO_TTL_MS = 60_000;

let apiInfoCache: { data: ValidateApiInfo; expiresAt: number } | null = null;
let apiInfoInFlight: Promise<ValidateApiInfo> | null = null;

function nowMs(): number {
  return Date.now();
}

function buildValidateApiInfo(): ValidateApiInfo {
  return {
    message: 'Admin Activation Code Validation API',
    usage: 'POST with activation_code, telegram_id, and bot_token'
  };
}

async function getValidateApiInfoCached(): Promise<ValidateApiInfo> {
  const cached = apiInfoCache;
  const ts = nowMs();

  if (cached && cached.expiresAt > ts) {
    return cached.data;
  }

  if (apiInfoInFlight) {
    return apiInfoInFlight;
  }

  apiInfoInFlight = Promise.resolve(buildValidateApiInfo())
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

function mapValidationErrorStatus(error?: string): number {
  return error === 'Invalid bot token' ? 404 : 400;
}

function buildValidatePayload(body: ValidateCodeParams) {
  return {
    activation_code: body.activation_code,
    telegram_id: body.telegram_id,
    telegram_username: body.telegram_username,
    bot_token: body.bot_token
  };
}

export const POST = withErrorHandler(async (request: NextRequest) => {
  const body = await parseBody<ValidateCodeParams>(request);
  validateRequired(body, ['activation_code', 'telegram_id', 'bot_token']);

  const result = await adminActivationService.validateActivationCode(buildValidatePayload(body));

  if (!result.success) {
    const statusCode = mapValidationErrorStatus(result.error);
    return errorResponse(result.error || 'Validation failed', statusCode);
  }

  return NextResponse.json(result);
});

export const GET = withErrorHandler(async (_request: NextRequest) => {
  const payload = await getValidateApiInfoCached();
  return NextResponse.json(payload);
});

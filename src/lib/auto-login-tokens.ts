import { logger } from './logger';
import { createServiceRoleSupabase } from './supabase'

export interface AutoLoginToken {
  success: boolean
  token?: string
  expires_at?: string
  error_message?: string
}

export interface ValidateTokenResult {
  success: boolean
  telegram_id?: number
  bot_id?: string
  bot_slug?: string
  error_message?: string
}

type RpcResult = {
  success?: boolean
  token?: string
  expires_at?: string
  telegram_id?: number
  bot_id?: string
  bot_slug?: string
  error_message?: string
}

const UNKNOWN_ERROR_MESSAGE = 'Unknown error'

function getRpcResult(data: unknown): RpcResult | null {
  if (Array.isArray(data)) {
    return (data[0] as RpcResult) ?? null
  }

  return (data as RpcResult) ?? null
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : UNKNOWN_ERROR_MESSAGE
}

export async function generateAutoLoginToken(
  telegram_id: number,
  bot_id: string,
  bot_slug: string,
  expiry_minutes: number = 5
): Promise<AutoLoginToken> {
  try {
    const supabase = createServiceRoleSupabase()

    // Call database function to generate token
    const { data, error } = await supabase.rpc('generate_auto_login_token', {
      p_telegram_id: telegram_id,
      p_bot_id: bot_id,
      p_bot_slug: bot_slug,
      p_expiry_minutes: expiry_minutes,
    })

    if (error) {
      logger.error('Error generating auto-login token:', error)
      return {
        success: false,
        error_message: error.message,
      }
    }

    const result = getRpcResult(data)

    if (!result || !result.success) {
      return {
        success: false,
        error_message: result?.error_message || 'Failed to generate token',
      }
    }

    return {
      success: true,
      token: result.token,
      expires_at: result.expires_at,
    }
  } catch (error) {
    logger.error('Exception in generateAutoLoginToken:', error)
    return {
      success: false,
      error_message: getErrorMessage(error),
    }
  }
}

export async function validateAutoLoginToken(
  token: string
): Promise<ValidateTokenResult> {
  try {
    const supabase = createServiceRoleSupabase()

    // Call database function to validate and consume token
    const { data, error } = await supabase.rpc('validate_auto_login_token', {
      p_token: token,
    })

    if (error) {
      logger.error('Error validating auto-login token:', error)
      return {
        success: false,
        error_message: error.message,
      }
    }

    const result = getRpcResult(data)

    if (!result || !result.success) {
      return {
        success: false,
        error_message: result?.error_message || 'Invalid or expired token',
      }
    }

    return {
      success: true,
      telegram_id: result.telegram_id,
      bot_id: result.bot_id,
      bot_slug: result.bot_slug,
    }
  } catch (error) {
    logger.error('Exception in validateAutoLoginToken:', error)
    return {
      success: false,
      error_message: getErrorMessage(error),
    }
  }
}

export async function cleanupExpiredTokens(): Promise<number> {
  try {
    const supabase = createServiceRoleSupabase()

    const { data, error } = await supabase.rpc('cleanup_expired_auto_login_tokens')

    if (error) {
      logger.error('Error cleaning up expired tokens:', error)
      return 0
    }

    return data || 0
  } catch (error) {
    logger.error('Exception in cleanupExpiredTokens:', error)
    return 0
  }
}

export function buildAutoLoginUrl(base_url: string, token: string): string {
  const cleanBaseUrl = base_url.replace(/\/$/, '')

  return `${cleanBaseUrl}/api/storefront/auto-login?token=${encodeURIComponent(token)}`
}

import { HashTokens } from '../types'

export function parseHashTokens(): HashTokens {
  if (typeof window === 'undefined') {
    return {
      accessToken: null,
      refreshToken: null,
      recoveryType: null,
    }
  }

  const hashParams = new URLSearchParams(window.location.hash.substring(1))
  
  return {
    accessToken: hashParams.get('access_token'),
    refreshToken: hashParams.get('refresh_token'),
    recoveryType: hashParams.get('type'),
  }
}

export function shouldRedirectToResetPassword(
  recoveryType: string | null,
  nextParam: string | null
): boolean {
  return recoveryType === 'recovery' || nextParam === '/auth/reset-password'
}

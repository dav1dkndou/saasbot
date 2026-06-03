import { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { createRouteHandlerSupabase } from '@/lib/supabase'
import { logger } from '@/lib/logger'

const AUTH_ERRORS = {
  UNAUTHORIZED: 'Unauthorized',
  PROFILE_NOT_FOUND: 'User profile not found',
  ACCOUNT_SUSPENDED: 'User account is suspended'
} as const

type AuthenticatedUser = Awaited<ReturnType<typeof resolveAuthenticatedUser>>

async function resolveAuthenticatedUser() {
  const supabase = await createRouteHandlerSupabase()
  const { data: { user }, error: authError } = await supabase.auth.getUser()

  if (authError || !user) {
    throw new Error(AUTH_ERRORS.UNAUTHORIZED)
  }

  return user
}

export async function checkUserNotSuspended(_request: NextRequest) {
  const supabase = await createRouteHandlerSupabase()
  const user = await resolveAuthenticatedUser()

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, email, full_name, subscription_status')
    .eq('user_id', user.id)
    .single()

  if (profileError || !profile) {
    throw new Error(AUTH_ERRORS.PROFILE_NOT_FOUND)
  }

  if (profile.subscription_status === 'suspended') {
    throw new Error(AUTH_ERRORS.ACCOUNT_SUSPENDED)
  }

  return {
    user,
    profile
  }
}

export function withSuspendedCheck(
  handler: (request: NextRequest, context: { user: Awaited<ReturnType<typeof checkUserNotSuspended>> }) => Promise<NextResponse>
) {
  return async (request: NextRequest) => {
    try {
      const result = await checkUserNotSuspended(request)
      return handler(request, { user: result })
    } catch (error) {
      const message = error instanceof Error ? error.message : AUTH_ERRORS.UNAUTHORIZED

      if (message === AUTH_ERRORS.ACCOUNT_SUSPENDED) {
        logger.warn('[Auth] Suspended user attempted access')
        return NextResponse.json(
          { error: 'Account is suspended. Please contact support.' },
          { status: 403 }
        )
      }

      return NextResponse.json(
        { error: message },
        { status: 401 }
      )
    }
  }
}

export async function validateUserSession(_request: NextRequest) {
  const user: AuthenticatedUser = await resolveAuthenticatedUser()

  return { user }
}

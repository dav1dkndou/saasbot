import { logger } from '@/lib/logger'
import { createServiceRoleSupabase, createServerSupabase } from '@/lib/supabase'
import { redirect } from 'next/navigation'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type VerificationReason = 'DATABASE_ERROR' | 'NOT_SUPER_ADMIN' | 'VERIFICATION_ERROR'

interface SuperAdminVerifyResult {
  isValid: boolean
  reason?: VerificationReason
  userEmail?: string
}

const LOGIN_PATH = '/auth/login'
const UNAUTHORIZED_PATH = '/?error=insufficient_permissions'

function redirectToLogin(): never {
  redirect(LOGIN_PATH)
}

function redirectToUnauthorized(): never {
  redirect(UNAUTHORIZED_PATH)
}

async function verifySuperAdminSession(userId: string): Promise<SuperAdminVerifyResult> {
  try {
    const supabase = createServiceRoleSupabase()
    const { data: superAdmin, error } = await supabase
      .from('super_admins')
      .select('id, status, email')
      .eq('user_id', userId)
      .eq('status', 'active')
      .maybeSingle()

    if (error) {
      console.error(' [ServerSuperAdminGuard] Database error:', error.message)
      return { isValid: false, reason: 'DATABASE_ERROR' }
    }

    if (!superAdmin) {
      return { isValid: false, reason: 'NOT_SUPER_ADMIN' }
    }

    return { isValid: true, userEmail: superAdmin.email }
  } catch (error) {
    console.error(' [ServerSuperAdminGuard] Verification error:', error)
    return { isValid: false, reason: 'VERIFICATION_ERROR' }
  }
}

export default async function ServerSuperAdminGuard({ children }: { children: React.ReactNode }) {
  const serverSupabase = await createServerSupabase()
  const {
    data: { user },
    error: authError,
  } = await serverSupabase.auth.getUser()

  if (authError) {
    console.warn(' [ServerSuperAdminGuard] Auth error:', authError.message)
    redirectToLogin()
  }

  if (!user) {
    logger.dev('[ServerSuperAdminGuard] No authenticated user')
    redirectToLogin()
  }

  const verification = await verifySuperAdminSession(user.id)

  if (!verification.isValid) {
    console.warn(
      ` [ServerSuperAdminGuard] Unauthorized access attempt by ${user.email} (${verification.reason})`
    )
    redirectToUnauthorized()
  }

  logger.dev(`[ServerSuperAdminGuard] Access granted to ${verification.userEmail}`)
  return <>{children}</>
}

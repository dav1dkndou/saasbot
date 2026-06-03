import { createClientComponentClient } from '@supabase/auth-helpers-nextjs'
import type { SuperAdminCheck } from '../types'

const CREATE_SESSION_ERROR_MESSAGE = 'Failed to create session from tokens'
const EXCHANGE_CODE_ERROR_MESSAGE = 'Failed to exchange code for session'

const getSupabaseClient = () => createClientComponentClient()

const fetchActiveSuperAdmin = async (userId: string): Promise<SuperAdminCheck | null> => {
  const supabase = getSupabaseClient()
  const { data, error } = await supabase
    .from('super_admins')
    .select('id,status,email')
    .eq('user_id', userId)
    .eq('status', 'active')
    .maybeSingle<SuperAdminCheck>()

  if (error) {
    return null
  }

  return data
}

export async function setSessionFromTokens(
  accessToken: string,
  refreshToken: string
): Promise<void> {
  const supabase = getSupabaseClient()

  const { error } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken
  })

  if (error) {
    throw new Error(CREATE_SESSION_ERROR_MESSAGE)
  }
}

export async function exchangeCodeForSession(code: string): Promise<void> {
  const supabase = getSupabaseClient()

  const { error } = await supabase.auth.exchangeCodeForSession(code)

  if (error) {
    throw new Error(EXCHANGE_CODE_ERROR_MESSAGE)
  }
}

export async function checkSuperAdminStatus(
  userId: string
): Promise<SuperAdminCheck | null> {
  return fetchActiveSuperAdmin(userId)
}

import { logger } from '@/lib/logger'
import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleSupabase } from '@/lib/supabase'
import { ActivityLogger, ActivityTypes, ResourceTypes } from '@/lib/activity-logger'

type LoginBody = {
  email?: string
  password?: string
}

const SESSION_TTL_SECONDS = 24 * 60 * 60
const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000

const encodeSessionToken = (payload: Record<string, unknown>): string => {
  return Buffer.from(JSON.stringify(payload)).toString('base64')
}

export async function POST(request: NextRequest) {
  try {
    const { email, password } = (await request.json()) as LoginBody

    if (!email || !password) {
      return NextResponse.json({ success: false, error: 'Email and password required' }, { status: 400 })
    }

    const supabase = createServiceRoleSupabase()

    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email,
      password
    })

    if (authError || !authData.user) {
      return NextResponse.json({ success: false, error: 'Invalid credentials' }, { status: 401 })
    }

    const { data: superAdmin, error: saError } = await supabase
      .from('super_admins')
      .select('id,status,email')
      .eq('user_id', authData.user.id)
      .eq('status', 'active')
      .maybeSingle()

    if (saError || !superAdmin) {
      return NextResponse.json({ success: false, error: 'Access denied. Not a super admin.' }, { status: 403 })
    }

    const sessionData = {
      userId: authData.user.id,
      email: superAdmin.email,
      superAdminId: superAdmin.id,
      expiresAt: Date.now() + SESSION_TTL_MS
    }

    const sessionToken = encodeSessionToken(sessionData)

    const activityLogger = new ActivityLogger(request)
    await activityLogger.log({
      user_id: authData.user.id,
      action: ActivityTypes.SUPERADMIN_LOGIN,
      resource_type: ResourceTypes.AUTHENTICATION,
      description: 'Super admin logged in',
      metadata: { email: superAdmin.email }
    })

    const response = NextResponse.json({ success: true, user: { email: superAdmin.email } })

    response.cookies.set('super-admin-session', sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: SESSION_TTL_SECONDS,
      path: '/'
    })

    return response

  } catch (error) {
    logger.error('Super admin login error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

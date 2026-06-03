import { logger } from '@/lib/logger'
import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleSupabase } from '@/lib/supabase'

type CreateSessionBody = {
  userId?: string
  email?: string
  superAdminId?: string
}

const SESSION_TTL_SECONDS = 24 * 60 * 60
const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000

const encodeSessionToken = (payload: Record<string, unknown>): string => {
  return Buffer.from(JSON.stringify(payload)).toString('base64')
}

export async function POST(request: NextRequest) {
  try {
    const { userId, email, superAdminId } = (await request.json()) as CreateSessionBody

    if (!userId || !email || !superAdminId) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 })
    }

    const supabase = createServiceRoleSupabase()
    const { data: superAdmin, error } = await supabase
      .from('super_admins')
      .select('id,status,email')
      .eq('user_id', userId)
      .eq('id', superAdminId)
      .eq('status', 'active')
      .maybeSingle()

    if (error || !superAdmin) {
      return NextResponse.json({ success: false, error: 'Not authorized' }, { status: 403 })
    }

    const sessionData = {
      userId,
      email: superAdmin.email,
      superAdminId: superAdmin.id,
      expiresAt: Date.now() + SESSION_TTL_MS
    }

    const sessionToken = encodeSessionToken(sessionData)

    await supabase.from('activity_logs').insert({
      user_id: userId,
      action: 'superadmin.session_created',
      resource_type: 'authentication',
      description: 'Super admin session created via regular login',
      metadata: { email: superAdmin.email }
    })

    const response = NextResponse.json({ success: true })
    response.cookies.set('super-admin-session', sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: SESSION_TTL_SECONDS,
      path: '/'
    })

    return response

  } catch (error) {
    logger.error('Create session error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

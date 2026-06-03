import { logger } from '@/lib/logger'
import { NextRequest, NextResponse } from 'next/server'
import { assertSuperAdmin, SuperAdminUnauthorizedError } from '@/app/api/super-admin/_utils'

type UpdateUserBody = {
    userId?: unknown
    authUserId?: unknown
    fullName?: unknown
    email?: unknown
    password?: unknown
}

type ProfileAuthRow = {
    user_id: string | null
}

type CacheEntry<T> = {
    value: T
    expiresAt: number
}

const PROFILE_AUTH_CACHE_TTL_MS = 30000
const MAX_PROFILE_AUTH_CACHE_ENTRIES = 300
const profileAuthCache = new Map<string, CacheEntry<string>>()

function toObject(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return {}
    }
    return value as Record<string, unknown>
}

function readCachedProfileAuthId(profileId: string): string | null {
    const now = Date.now()
    const entry = profileAuthCache.get(profileId)
    if (!entry) return null
    if (entry.expiresAt <= now) {
        profileAuthCache.delete(profileId)
        return null
    }
    return entry.value
}

function writeCachedProfileAuthId(profileId: string, authUserId: string): void {
    const now = Date.now()
    profileAuthCache.set(profileId, {
        value: authUserId,
        expiresAt: now + PROFILE_AUTH_CACHE_TTL_MS
    })

    if (profileAuthCache.size <= MAX_PROFILE_AUTH_CACHE_ENTRIES) return

    for (const [key, entry] of profileAuthCache) {
        if (entry.expiresAt <= now) {
            profileAuthCache.delete(key)
        }
        if (profileAuthCache.size <= MAX_PROFILE_AUTH_CACHE_ENTRIES) {
            return
        }
    }

    const oldestKey = profileAuthCache.keys().next().value
    if (typeof oldestKey === 'string') {
        profileAuthCache.delete(oldestKey)
    }
}

async function resolveAuthUserId(
    supabase: Awaited<ReturnType<typeof assertSuperAdmin>>['supabaseSrv'],
    profileId: string,
    authUserIdInput: string | null
): Promise<string | null> {
    if (authUserIdInput) {
        writeCachedProfileAuthId(profileId, authUserIdInput)
        return authUserIdInput
    }

    const cached = readCachedProfileAuthId(profileId)
    if (cached) return cached

    const { data } = await supabase
        .from('profiles')
        .select('user_id')
        .eq('id', profileId)
        .maybeSingle()

    const profile = data as ProfileAuthRow | null
    const authUserId = profile?.user_id || null

    if (authUserId) {
        writeCachedProfileAuthId(profileId, authUserId)
    }

    return authUserId
}

export async function POST(request: NextRequest) {
    try {
        const { supabaseSrv: supabase } = await assertSuperAdmin(request)

        const body = toObject(await request.json()) as UpdateUserBody
        const userId = typeof body.userId === 'string' ? body.userId : ''
        const authUserId = typeof body.authUserId === 'string' ? body.authUserId : null
        const fullName = body.fullName as string | null | undefined
        const email = body.email as string | null | undefined
        const password = typeof body.password === 'string' ? body.password : ''

        if (!userId) {
            return NextResponse.json(
                { success: false, error: 'User ID is required' },
                { status: 400 }
            )
        }

        const { data, error } = await supabase
            .from('profiles')
            .update({
                full_name: fullName,
                email: email,
                updated_at: new Date().toISOString()
            })
            .eq('id', userId)
            .select()
            .single()

        if (error) {
            logger.error('Error updating user:', error)
            return NextResponse.json(
                { success: false, error: 'Failed to update user', details: error.message },
                { status: 500 }
            )
        }

        if (password && password.trim()) {
            const targetAuthUserId = await resolveAuthUserId(supabase, userId, authUserId)

            if (!targetAuthUserId) {
                return NextResponse.json(
                    { success: false, error: 'Profile updated but failed to update password', details: 'Auth user not found' },
                    { status: 500 }
                )
            }

            const { error: authError } = await supabase.auth.admin.updateUserById(
                targetAuthUserId,
                { password: password }
            )

            if (authError) {
                logger.error('Error updating password:', authError)
                return NextResponse.json(
                    { success: false, error: 'Profile updated but failed to update password', details: authError.message },
                    { status: 500 }
                )
            }
        }

        return NextResponse.json({ success: true, data })
    } catch (error) {
        if (error instanceof SuperAdminUnauthorizedError) {
            return NextResponse.json(
                { success: false, error: 'Unauthorized' },
                { status: 401 }
            )
        }
        logger.error('Error in update user API:', error)
        return NextResponse.json(
            { success: false, error: 'Internal server error' },
            { status: 500 }
        )
    }
}

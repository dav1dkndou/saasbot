import { createMiddlewareClient } from '@supabase/auth-helpers-nextjs'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

const PUBLIC_ROUTES = [
    '/auth/callback',
    '/dashboard-selection',
    '/auth/suspended',
    '/auth/login',
    '/auth/register',
    '/auth/forgot-password',
    '/auth/reset-password',
    '/',
    '/api/auth',
    '/api/webhook',
    '/api/admin/sync-webhooks',
    '/api/storefront',
    '/api/telegram/webhook',
    '/api/orders/create-qris-invoice-sakurupiah',
    '/api/orders/create-qris-invoice-sekalipay',
    '/api/settings/payment-gateway',
    '/api/topup/create-invoice-sakurupiah',
    '/api/topup/create-invoice-sekalipay',
    '/api/customers/balance',
    '/api/bot-usage/track',
    '/api/cron',
    '/api/payments/process-completion',
    '/api/payments/check-pending',
    '/api/telegram/notify-product-delivery',
    '/api/telegram/notify-topup-success',
    '/api/admin-activation',
    '/api/orders/check-status-sakurupiah',
    '/api/orders/check-status-sekalipay',
    '/api/topup/check-status-sakurupiah',
    '/api/topup/check-status-sekalipay',
    '/api/subscription/transaction-limits',
    '/api/orders/create-balance-order',
    '/api/broadcast'
] as const

type MiddlewareProfile = {
    subscription_status?: string | null
    email?: string
}

function isPathOrChild(path: string, route: string): boolean {
    return path === route || path.startsWith(`${route}/`)
}

function isPublicRoute(path: string): boolean {
    return PUBLIC_ROUTES.some((route) => isPathOrChild(path, route))
}

function redirectToLogin(req: NextRequest, path: string, sessionExpired = false): NextResponse {
    const loginUrl = new URL('/auth/login', req.url)
    loginUrl.searchParams.set('returnUrl', path)
    if (sessionExpired) {
        loginUrl.searchParams.set('sessionExpired', 'true')
    }
    return NextResponse.redirect(loginUrl)
}

function unauthorizedResponse(message: string, code: string): NextResponse {
    return NextResponse.json(
        {
            error: 'Unauthorized',
            message,
            code
        },
        { status: 401 }
    )
}

function expiredSessionResponse(): NextResponse {
    return NextResponse.json(
        {
            error: 'Session expired',
            message: 'Your session has expired. Please login again.',
            code: 'SESSION_EXPIRED'
        },
        { status: 401 }
    )
}

function internalErrorResponse(): NextResponse {
    return NextResponse.json(
        {
            error: 'Internal server error',
            message: 'An unexpected error occurred during authentication.',
            code: 'INTERNAL_ERROR'
        },
        {
            status: 500,
            headers: {
                'Content-Type': 'application/json'
            }
        }
    )
}

function canonicalizeBasePath(req: NextRequest): NextResponse | null {
    const path = req.nextUrl.pathname

    if (path === '/saasbot/saasbot' || path.startsWith('/saasbot/saasbot/')) {
        const normalizedPath = path.replace('/saasbot/saasbot', '/saasbot')
        const normalizedUrl = new URL(`${normalizedPath}${req.nextUrl.search}`, req.url)
        return NextResponse.redirect(normalizedUrl, 308)
    }

    if (path === '/saasbot' || path.startsWith('/saasbot/')) {
        const canonicalAppPath = path.slice('/saasbot'.length) || '/'
        const normalizedUrl = new URL(`${canonicalAppPath}${req.nextUrl.search}`, req.url)
        return NextResponse.redirect(normalizedUrl, 308)
    }

    return null
}

export async function middleware(req: NextRequest) {
    const res = NextResponse.next()
    const path = req.nextUrl.pathname

    const canonicalRedirect = canonicalizeBasePath(req)
    if (canonicalRedirect) {
        return canonicalRedirect
    }

    if (path.startsWith('/api/')) {
        return res
    }

    if (isPublicRoute(path)) {
        return res
    }

    const supabase = createMiddlewareClient({ req, res })

    try {
        const {
            data: { session },
            error: sessionError
        } = await supabase.auth.getSession()

        if (sessionError) {
            console.error('[Middleware] Session error:', sessionError.message)

            if (path.startsWith('/super-admin/api')) {
                return expiredSessionResponse()
            }

            if (path.startsWith('/api/')) {
                return expiredSessionResponse()
            }

            if (path.startsWith('/dashboard')) {
                return redirectToLogin(req, path, true)
            }

            if (path.startsWith('/super-admin')) {
                return redirectToLogin(req, path, true)
            }
        }

        if (!session) {
            const hasSuperAdminSession = req.cookies.get('super-admin-session')
            if (hasSuperAdminSession) {
                console.warn('[Middleware] Removing super-admin-session (no Supabase session)')
                res.cookies.delete('super-admin-session')
            }

            if (path.startsWith('/super-admin/api')) {
                return unauthorizedResponse('Authentication required to access this resource.', 'AUTH_REQUIRED')
            }

            if (path.startsWith('/dashboard')) {
                return redirectToLogin(req, path)
            }

            if (path.startsWith('/super-admin')) {
                return redirectToLogin(req, path)
            }

            if (path.startsWith('/api/') && !path.startsWith('/api/auth/')) {
                return unauthorizedResponse('Authentication required to access this resource.', 'AUTH_REQUIRED')
            }

            return res
        }

        let profile: MiddlewareProfile | null = null
        if (path.startsWith('/dashboard') || path.startsWith('/api/')) {
            const { data: profileData, error: profileError } = await supabase
                .from('profiles')
                .select('subscription_status, email')
                .eq('user_id', session.user.id)
                .single()

            if (profileError) {
                console.error('[Middleware] Profile error:', profileError.message)

                const loginUrl = new URL('/auth/login', req.url)
                loginUrl.searchParams.set('error', 'profile_not_found')
                return NextResponse.redirect(loginUrl)
            }

            profile = profileData
        }

        if ((path.startsWith('/dashboard') || path.startsWith('/api/')) && profile?.subscription_status === 'suspended') {
            if (path.startsWith('/api/')) {
                return NextResponse.json(
                    {
                        error: 'Account suspended',
                        message: 'Your account has been suspended. Please contact support.',
                        code: 'ACCOUNT_SUSPENDED'
                    },
                    { status: 403 }
                )
            }

            return NextResponse.redirect(new URL('/auth/suspended', req.url))
        }

        if (path.startsWith('/super-admin') && !path.startsWith('/super-admin/api')) {
            const { data: superAdmin, error: superAdminError } = await supabase
                .from('super_admins')
                .select('status')
                .eq('user_id', session.user.id)
                .eq('status', 'active')
                .single()

            if (superAdminError || !superAdmin) {
                console.warn(`[Middleware] Unauthorized super-admin access attempt by ${session.user.email || 'unknown'}`)
                const homeUrl = new URL('/', req.url)
                homeUrl.searchParams.set('error', 'insufficient_permissions')
                return NextResponse.redirect(homeUrl)
            }
        }

        if (path.startsWith('/auth/') && !PUBLIC_ROUTES.includes(path as typeof PUBLIC_ROUTES[number])) {
            return NextResponse.redirect(new URL('/dashboard', req.url))
        }
    } catch (error) {
        console.error('[Middleware] Unexpected error:', error)

        if (path.startsWith('/api/')) {
            return internalErrorResponse()
        }

        return NextResponse.redirect(new URL('/', req.url))
    }

    return res
}

export const config = {
    matcher: [
        '/dashboard/:path*',
        '/auth/:path*',
        '/super-admin/:path*',
        '/dashboard-selection'
    ]
}

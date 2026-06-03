import { SignJWT, jwtVerify } from 'jose'
import { cookies } from 'next/headers'

import { logger } from './logger'

const SESSION_DURATION = 24 * 60 * 60
const SESSION_COOKIE_NAME = 'storefront_session'
const IDLE_TIMEOUT = 30 * 60 * 1000
const REFRESH_THRESHOLD = 60 * 60

type SessionStatus = {
    authenticated: boolean
    customerName?: string
    botId?: string
    isIdle: boolean
    needsRefresh: boolean
    expiresIn?: number
}

type CustomerDataInput = {
    id: string
    telegram_id: number
    username?: string
    first_name: string
    last_name?: string
    balance: number
    total_orders: number
    total_spent: number
}

function nowMs(): number {
    return Date.now()
}

function nowSec(): number {
    return Math.floor(nowMs() / 1000)
}

function getJWTSecret(): Uint8Array {
    const secret = process.env.JWT_SECRET || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

    if (!secret) {
        throw new Error('JWT_SECRET or NEXT_PUBLIC_SUPABASE_ANON_KEY environment variable is required')
    }

    return new TextEncoder().encode(secret)
}

function mapCustomerDataFromSession(session: CustomerSession): CustomerDataInput {
    return {
        id: session.customerId,
        telegram_id: session.telegramId,
        username: session.username,
        first_name: session.firstName,
        last_name: session.lastName,
        balance: session.balance,
        total_orders: session.totalOrders,
        total_spent: session.totalSpent
    }
}

async function getCookieStore() {
    return cookies()
}

function normalizeSessionPayload(payload: unknown): CustomerSession | null {
    if (!payload || typeof payload !== 'object') {
        return null
    }

    const data = payload as Partial<CustomerSession>

    if (!data.customerId || !data.botId || !data.firstName || typeof data.telegramId !== 'number') {
        return null
    }

    return data as CustomerSession
}

export interface CustomerSession {
    customerId: string
    telegramId: number
    botId: string
    username?: string
    firstName: string
    lastName?: string
    balance: number
    totalOrders: number
    totalSpent: number
    lastActivity: number
    iat: number
    exp: number
}

export async function createCustomerSession(
    customerData: CustomerDataInput,
    botId: string
): Promise<string> {
    const secret = getJWTSecret()

    return new SignJWT({
        customerId: customerData.id,
        telegramId: customerData.telegram_id,
        botId,
        username: customerData.username,
        firstName: customerData.first_name,
        lastName: customerData.last_name,
        balance: customerData.balance,
        totalOrders: customerData.total_orders,
        totalSpent: customerData.total_spent,
        lastActivity: nowMs()
    })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuedAt()
        .setExpirationTime(`${SESSION_DURATION}s`)
        .sign(secret)
}

export async function verifyCustomerSession(token: string): Promise<CustomerSession | null> {
    try {
        const secret = getJWTSecret()
        const { payload } = await jwtVerify(token, secret)

        return normalizeSessionPayload(payload)
    } catch (error) {
        logger.error('Session verification failed:', error)
        return null
    }
}

export async function setCustomerSessionCookie(token: string): Promise<void> {
    const cookieStore = await getCookieStore()

    cookieStore.set(SESSION_COOKIE_NAME, token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: SESSION_DURATION,
        path: '/'
    })
}

export async function getCustomerSession(): Promise<CustomerSession | null> {
    try {
        const cookieStore = await getCookieStore()
        const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME)

        if (!sessionCookie?.value) {
            return null
        }

        return verifyCustomerSession(sessionCookie.value)
    } catch (error) {
        logger.error('Failed to get customer session:', error)
        return null
    }
}

export async function getCustomerSessionForBot(botId: string): Promise<CustomerSession | null> {
    const session = await getCustomerSession()

    if (!session) {
        return null
    }

    if (session.botId !== botId) {
        logger.warn(`Session bot mismatch: expected ${botId}, got ${session.botId}`)
        return null
    }

    return session
}

export async function clearCustomerSession(): Promise<void> {
    const cookieStore = await getCookieStore()
    cookieStore.delete(SESSION_COOKIE_NAME)
}

export function sessionNeedsRefresh(session: CustomerSession): boolean {
    return session.exp - nowSec() < REFRESH_THRESHOLD
}

export function sessionIsIdle(session: CustomerSession): boolean {
    const lastActivity = session.lastActivity || 0
    return nowMs() - lastActivity > IDLE_TIMEOUT
}

export async function refreshCustomerSession(
    customerId: string,
    botId: string
): Promise<string | null> {
    try {
        const session = await getCustomerSession()

        if (!session || session.customerId !== customerId || session.botId !== botId) {
            return null
        }

        if (sessionIsIdle(session)) {
            logger.dev(`Session idle timeout for customer ${customerId}`)
            await clearCustomerSession()
            return null
        }

        const newToken = await createCustomerSession(mapCustomerDataFromSession(session), botId)
        await setCustomerSessionCookie(newToken)

        return newToken
    } catch (error) {
        logger.error('Failed to refresh session:', error)
        return null
    }
}

export const SESSION_CONFIG = {
    DURATION: SESSION_DURATION,
    IDLE_TIMEOUT,
    REFRESH_THRESHOLD,
    COOKIE_NAME: SESSION_COOKIE_NAME
}

export async function updateSessionActivity(): Promise<boolean> {
    try {
        const session = await getCustomerSession()

        if (!session) {
            return false
        }

        const newToken = await createCustomerSession(mapCustomerDataFromSession(session), session.botId)
        await setCustomerSessionCookie(newToken)

        return true
    } catch (error) {
        logger.error('Failed to update session activity:', error)
        return false
    }
}

export async function isCustomerAuthenticated(): Promise<boolean> {
    const session = await getCustomerSession()

    if (!session) {
        return false
    }

    if (sessionIsIdle(session)) {
        await clearCustomerSession()
        return false
    }

    return true
}

export async function getSessionStatus(): Promise<SessionStatus> {
    const session = await getCustomerSession()

    if (!session) {
        return {
            authenticated: false,
            isIdle: false,
            needsRefresh: false
        }
    }

    const idle = sessionIsIdle(session)
    const needsRefresh = sessionNeedsRefresh(session)
    const expiresIn = Math.max(0, session.exp - nowSec())

    return {
        authenticated: !idle,
        customerName: session.firstName,
        botId: session.botId,
        isIdle: idle,
        needsRefresh,
        expiresIn
    }
}

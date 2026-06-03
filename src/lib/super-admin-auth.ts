import { logger } from './logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { createMiddlewareClient } from '@supabase/auth-helpers-nextjs';

export interface SuperAdminSession {
  userId: string;
  email: string;
  superAdminId: string;
}

type SuperAdminRow = {
  id: string;
  status: string;
  email: string;
};

type SessionCookiePayload = {
  userId: string;
  email: string;
  superAdminId: string;
  expiresAt?: number;
};

const SUPER_ADMIN_SESSION_COOKIE = 'super-admin-session';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseSessionCookie(rawValue: string): SessionCookiePayload | null {
  try {
    const decoded = Buffer.from(rawValue, 'base64').toString('utf-8');
    const payload = JSON.parse(decoded) as unknown;

    if (!isObject(payload)) {
      return null;
    }

    const userId = typeof payload.userId === 'string' ? payload.userId : '';
    const email = typeof payload.email === 'string' ? payload.email : '';
    const superAdminId = typeof payload.superAdminId === 'string' ? payload.superAdminId : '';
    const expiresAt = typeof payload.expiresAt === 'number' ? payload.expiresAt : undefined;

    if (!userId || !email || !superAdminId) {
      return null;
    }

    if (expiresAt && Date.now() > expiresAt) {
      return null;
    }

    return { userId, email, superAdminId, expiresAt };
  } catch (error) {
    logger.error('Error parsing custom session:', error);
    return null;
  }
}

async function getActiveSuperAdminByUserId(userId: string): Promise<SuperAdminRow | null> {
  const supabase = createServiceRoleSupabase();
  const { data, error } = await supabase
    .from('super_admins')
    .select('id,status,email')
    .eq('user_id', userId)
    .eq('status', 'active')
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  return data as SuperAdminRow;
}

async function getActiveSuperAdminByUserAndId(userId: string, superAdminId: string): Promise<SuperAdminRow | null> {
  const supabase = createServiceRoleSupabase();
  const { data, error } = await supabase
    .from('super_admins')
    .select('id,status,email')
    .eq('user_id', userId)
    .eq('id', superAdminId)
    .eq('status', 'active')
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  return data as SuperAdminRow;
}

function toSession(userId: string, email: string, superAdminId: string): SuperAdminSession {
  return { userId, email, superAdminId };
}

export async function verifySuperAdminSession(request: NextRequest, response?: NextResponse): Promise<SuperAdminSession | null> {
  try {
    const sessionToken = request.cookies.get(SUPER_ADMIN_SESSION_COOKIE)?.value;

    if (sessionToken) {
      const sessionData = parseSessionCookie(sessionToken);
      if (sessionData) {
        const superAdmin = await getActiveSuperAdminByUserAndId(sessionData.userId, sessionData.superAdminId);
        if (superAdmin) {
          return toSession(sessionData.userId, sessionData.email, sessionData.superAdminId);
        }
      }
    }

    const res = response || new NextResponse();
    const supabase = createMiddlewareClient({ req: request, res });
    const {
      data: { user }
    } = await supabase.auth.getUser();

    if (!user) {
      return null;
    }

    const superAdmin = await getActiveSuperAdminByUserId(user.id);
    if (!superAdmin) {
      return null;
    }

    return toSession(user.id, superAdmin.email, superAdmin.id);
  } catch (error) {
    logger.error('Session verification error:', error);
    return null;
  }
}

export function createUnauthorizedResponse() {
  return new Response(JSON.stringify({ error: 'Unauthorized' }), {
    status: 401,
    headers: { 'Content-Type': 'application/json' }
  });
}

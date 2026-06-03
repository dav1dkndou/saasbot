import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { ActivityLogger, ActivityTypes, ResourceTypes } from '@/lib/activity-logger';

type SuperAdminSessionCookie = {
  userId?: string;
  email?: string;
};

const decodeSessionCookie = (cookieValue: string): SuperAdminSessionCookie | null => {
  try {
    return JSON.parse(Buffer.from(cookieValue, 'base64').toString()) as SuperAdminSessionCookie;
  } catch {
    return null;
  }
};

const getSupabaseProjectRef = (): string => {
  return process.env.NEXT_PUBLIC_SUPABASE_URL?.match(/https:\/\/([^.]+)\./)?.[1] || '';
};

export async function POST(request: NextRequest) {
  try {
    const sessionCookie = request.cookies.get('super-admin-session')?.value;

    if (sessionCookie) {
      const sessionData = decodeSessionCookie(sessionCookie);

      if (sessionData?.userId) {
        const activityLogger = new ActivityLogger(request);
        await activityLogger.log({
          user_id: sessionData.userId,
          action: ActivityTypes.SUPERADMIN_LOGOUT,
          resource_type: ResourceTypes.AUTHENTICATION,
          description: 'Super admin logged out (full session cleanup)',
          metadata: { email: sessionData.email }
        });
      }
    }

    const response = NextResponse.json({
      success: true,
      message: 'Logged out from super admin and user session'
    });

    const hostname = request.nextUrl.hostname;
    const hostParts = hostname.split('.').filter(Boolean);
    const rootDomain = hostParts.length >= 2 ? hostParts.slice(-2).join('.') : null;

    const cookieVariants: Array<{ path: string; domain?: string }> = [
      { path: '/' },
      { path: '/', domain: hostname }
    ];

    if (rootDomain && rootDomain !== hostname) {
      cookieVariants.push({ path: '/', domain: `.${rootDomain}` });
    }

    cookieVariants.forEach((variant) => {
      response.cookies.set('super-admin-session', '', {
        expires: new Date(0),
        path: variant.path,
        ...(variant.domain ? { domain: variant.domain } : {})
      });
    });

    const supabaseProjectRef = getSupabaseProjectRef();

    const cookiesToClear = [
      `sb-${supabaseProjectRef}-auth-token`,
      `sb-${supabaseProjectRef}-auth-token-code-verifier`,
      'sb-access-token',
      'sb-refresh-token'
    ];

    cookiesToClear.forEach((cookieName) => {
      response.cookies.set(cookieName, '', {
        expires: new Date(0),
        path: '/'
      });
    });

    logger.dev('[SuperAdminLogout] Cleared both super admin and Supabase auth sessions');

    return response;
  } catch (error) {
    logger.error('Super admin logout error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

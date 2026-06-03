import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { verifySuperAdminSession } from '@/lib/super-admin-auth';

const handleVerify = async (request: NextRequest): Promise<NextResponse> => {
  try {
    logger.dev('[Verify Endpoint] Request received');
    logger.dev('[Verify Endpoint] Cookies:', request.cookies.getAll());

    const superAdminCookie = request.cookies.get('super-admin-session')?.value;
    if (!superAdminCookie) {
      logger.dev('[Verify Endpoint] No super-admin-session cookie found');
      return NextResponse.json({ success: false, authorized: false, error: 'No valid super admin session' }, { status: 401 });
    }

    const response = new NextResponse();

    const session = await verifySuperAdminSession(request, response);

    if (!session) {
      logger.dev('[Verify Endpoint] Session verification returned null');
      return NextResponse.json({ success: false, authorized: false, error: 'No valid session' }, { status: 401 });
    }

    logger.dev('[Verify Endpoint] Session verified successfully');
    return NextResponse.json({
      authorized: true,
      user: {
        id: session.userId,
        email: session.email,
        superAdminId: session.superAdminId
      }
    });
  } catch (error) {
    logger.error(' Verify endpoint error:', error);
    return NextResponse.json({ success: false, authorized: false, error: 'Verification failed' }, { status: 401 });
  }
};

export async function GET(request: NextRequest) {
  return handleVerify(request);
}

export async function POST(request: NextRequest) {
  return handleVerify(request);
}

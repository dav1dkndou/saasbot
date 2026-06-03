import { logger } from '@/lib/logger';
import { NextResponse } from 'next/server';
import { clearCustomerSession, getCustomerSession } from '@/lib/storefront-auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST() {
  try {
    const session = await getCustomerSession();

    if (session) {
      logger.dev(`Customer ${session.telegramId} logged out from bot ${session.botId}`);
    }

    await clearCustomerSession();

    return NextResponse.json({
      success: true,
      message: 'Logged out successfully'
    });
  } catch (error) {
    logger.error('Logout error:', error);

    try {
      await clearCustomerSession();
    } catch (clearError) {
      logger.error('Failed to clear session:', clearError);
    }

    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

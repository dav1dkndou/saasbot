import { logger } from '@/lib/logger';

const INSTRUMENTATION_PREFIX = '[Instrumentation]';
const WEBHOOK_SYNC_DELAY_MS = 10_000;

const getErrorMessage = (error: unknown): string => {
  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
};

const logInstrumentation = (message: string, ...args: unknown[]) => {
  logger.dev(`${INSTRUMENTATION_PREFIX} ${message}`, ...args);
};

export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') {
    return;
  }

  logInstrumentation('Server starting...');
  setTimeout(() => {
    void initWebhookSync();
  }, WEBHOOK_SYNC_DELAY_MS);
}

async function initWebhookSync() {
  try {
    if (process.env.NODE_ENV !== 'production') {
      logInstrumentation('Skipping webhook sync (not production)');
      return;
    }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL;
    logInstrumentation('Auto-syncing bot webhooks...');
    logInstrumentation('App URL:', appUrl || 'NOT SET');

    const syncedByStartupCall = await trySyncWithStartupCall(appUrl);
    if (syncedByStartupCall) {
      return;
    }

    await syncWebhooksDirectly(appUrl || '');
  } catch (error) {
    console.error(`${INSTRUMENTATION_PREFIX} Webhook sync failed:`, getErrorMessage(error));
  }
}

async function trySyncWithStartupCall(appUrl: string | undefined): Promise<boolean> {
  if (!appUrl) {
    return false;
  }

  try {
    const { syncWebhooksOnStartup } = await import('./features/admin-sync-webhooks');
    const data = await syncWebhooksOnStartup();
    logInstrumentation('Webhook sync completed:', data.stats);
    return true;
  } catch (httpError) {
    console.error(`${INSTRUMENTATION_PREFIX} HTTP sync failed:`, getErrorMessage(httpError));
    logInstrumentation('Falling back to direct service call...');
    return false;
  }
}

async function syncWebhooksDirectly(appUrl: string) {
  const { adminWebhooksService } = await import('@/services/admin-webhooks');
  const result = await adminWebhooksService.syncWebhooks(appUrl);
  logInstrumentation('Webhook sync completed (direct):', result.stats);
}

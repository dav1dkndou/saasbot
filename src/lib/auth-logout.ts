import { logger } from './logger';
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs';
import { toast } from 'sonner';
import { withAppBasePath } from './url-utils';

const DASHBOARD_PREFERENCE_KEY = 'dashboard-preference';
const SUCCESS_REDIRECT_DELAY_MS = 500;
const ERROR_REDIRECT_DELAY_MS = 1000;

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

function clearDashboardPreference(): void {
  if (!isBrowser()) {
    return;
  }

  localStorage.removeItem(DASHBOARD_PREFERENCE_KEY);
}

function redirectTo(path: string, delayMs = 0): void {
  if (!isBrowser()) {
    return;
  }

  if (delayMs <= 0) {
    window.location.href = path;
    return;
  }

  setTimeout(() => {
    window.location.href = path;
  }, delayMs);
}

function normalizeRedirectPath(path: string): string {
  if (!path) return withAppBasePath('/auth/login');
  if (/^https?:\/\//i.test(path)) return path;
  if (!path.startsWith('/')) return withAppBasePath(`/${path}`);
  return withAppBasePath(path);
}

export async function performLogout(redirectPath: string = '/auth/login'): Promise<void> {
  const finalRedirectPath = normalizeRedirectPath(redirectPath);

  try {
    const supabase = createClientComponentClient();
    const { error } = await supabase.auth.signOut();

    if (error) {
      logger.error('[Logout] Supabase signOut error:', error);
      toast.error('Logout gagal: ' + error.message);
      return;
    }

    clearDashboardPreference();
    toast.success('Berhasil logout! ');
    redirectTo(finalRedirectPath, SUCCESS_REDIRECT_DELAY_MS);
  } catch (error) {
    logger.error('[Logout] Unexpected error:', error);
    toast.error('Terjadi kesalahan saat logout. Silakan coba lagi.');

    clearDashboardPreference();
    redirectTo(finalRedirectPath, ERROR_REDIRECT_DELAY_MS);
  }
}

export function emergencyLogout(redirectPath = '/auth/login') {
  const finalRedirectPath = normalizeRedirectPath(redirectPath);

  try {
    if (isBrowser()) {
      localStorage.clear();
      sessionStorage.clear();
    }

    toast.info('Aplikasi di-reset. Silakan login kembali.');
  } finally {
    redirectTo(finalRedirectPath);
  }
}

export async function performLogoutWithConfirmation(
  redirectPath: string = '/auth/login'
): Promise<boolean> {
  if (!isBrowser()) return false;

  const confirmed = window.confirm('Apakah Anda yakin ingin logout?');

  if (!confirmed) {
    return false;
  }

  await performLogout(redirectPath);
  return true;
}

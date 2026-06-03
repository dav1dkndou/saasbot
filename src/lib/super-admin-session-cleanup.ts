'use client';

import { logger } from './logger';
import { withAppBasePath } from './url-utils';

const SUPER_ADMIN_COOKIE = 'super-admin-session';
const STOREFRONT_COOKIE = 'storefront_session';
const CUSTOMER_COOKIE = 'customer_session';
const REDIRECT_DELAY_MS = 500;
const FALLBACK_REDIRECT_DELAY_MS = 1000;

const SUPER_ADMIN_KEY_PARTS = ['super-admin', 'superadmin', 'admin-session'] as const;

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

function normalizeRedirectPath(path: string): string {
  if (!path) return withAppBasePath('/auth/login');
  if (/^https?:\/\//i.test(path)) return path;
  if (!path.startsWith('/')) return withAppBasePath(`/${path}`);
  return withAppBasePath(path);
}

function getRootDomain(hostname: string): string | null {
  const parts = hostname.split('.').filter(Boolean);
  if (parts.length < 2) {
    return null;
  }
  return parts.slice(-2).join('.');
}

function parseCookieNames(): string[] {
  return document.cookie
    .split(';')
    .map((cookie) => cookie.split('=')[0]?.trim())
    .filter((name): name is string => Boolean(name));
}

function removeCookieByName(name: string): void {
  const hostname = window.location.hostname;
  const rootDomain = getRootDomain(hostname);

  const variants = [
    `${name}=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/`,
    `${name}=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/;domain=${hostname}`
  ];

  if (rootDomain && rootDomain !== hostname) {
    variants.push(`${name}=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/;domain=.${rootDomain}`);
  }

  variants.forEach((cookieValue) => {
    document.cookie = cookieValue;
  });
}

function clearLocalStorageByPredicate(predicate: (key: string) => boolean): void {
  Object.keys(localStorage).forEach((key) => {
    if (predicate(key)) {
      localStorage.removeItem(key);
      logger.dev(` [SuperAdminCleanup] Removed localStorage: ${key}`);
    }
  });
}

function clearCookiesByPredicate(predicate: (name: string) => boolean, logPrefix: string): void {
  parseCookieNames().forEach((name) => {
    if (!predicate(name)) {
      return;
    }
    removeCookieByName(name);
    logger.dev(`${logPrefix} ${name}`);
  });
}

function isSuperAdminStorageKey(key: string): boolean {
  return (
    SUPER_ADMIN_KEY_PARTS.some((part) => key.includes(part)) ||
    key.startsWith('sa-') ||
    key === 'dashboard-preference'
  );
}

function isSuperAdminCookie(name: string): boolean {
  return SUPER_ADMIN_KEY_PARTS.some((part) => name.includes(part)) || name.startsWith('sa-');
}

function isAuthCookie(name: string): boolean {
  return (
    name.startsWith('sb-') ||
    name === SUPER_ADMIN_COOKIE ||
    name === STOREFRONT_COOKIE ||
    name === CUSTOMER_COOKIE
  );
}

function clearSupabaseLocalStorage(): void {
  Object.keys(localStorage).forEach((key) => {
    if (key.startsWith('sb-') || key.includes('supabase')) {
      localStorage.removeItem(key);
    }
  });
}

function redirectAfter(path: string, delayMs: number): void {
  setTimeout(() => {
    window.location.href = path;
  }, delayMs);
}

async function callSuperAdminLogoutApi(): Promise<void> {
  try {
    const { apiInstance } = await import('@/lib/axios');
    await apiInstance.post('/api/super-admin/auth/logout', null, {
      withCredentials: true
    });
    logger.dev('[SuperAdminLogout] Logout API successful');
  } catch (error) {
    logger.warn('[SuperAdminLogout] Logout API error:', error);
  }
}

async function signOutSupabaseClient(): Promise<void> {
  try {
    const { createClientComponentClient } = await import('@supabase/auth-helpers-nextjs');
    const supabase = createClientComponentClient();
    await supabase.auth.signOut();
    logger.dev('[SuperAdminLogout] Supabase auth signOut successful');
  } catch (error) {
    logger.warn('[SuperAdminLogout] Supabase signOut error:', error);
  }
}

export function clearSuperAdminSession(): void {
  if (!isBrowser()) return;

  try {
    logger.dev('[SuperAdminCleanup] Starting Super Admin session cleanup...');

    clearLocalStorageByPredicate(isSuperAdminStorageKey);

    sessionStorage.clear();
    logger.dev(' [SuperAdminCleanup] Cleared sessionStorage');

    clearCookiesByPredicate(isSuperAdminCookie, ' [SuperAdminCleanup] Cleared cookie:');

    logger.dev('[SuperAdminCleanup] Super Admin session cleanup completed');
  } catch (error) {
    logger.error(' [SuperAdminCleanup] Error during cleanup:', error);
  }
}

export async function performSuperAdminLogout(redirectPath: string = '/auth/login'): Promise<void> {
  const finalRedirectPath = normalizeRedirectPath(redirectPath);

  if (!isBrowser()) {
    return;
  }

  try {
    logger.dev('[SuperAdminLogout] Starting Super Admin logout with full sync...');

    clearSuperAdminSession();
    await callSuperAdminLogoutApi();
    await signOutSupabaseClient();

    clearSupabaseLocalStorage();
    clearCookiesByPredicate(isAuthCookie, ' [SuperAdminLogout] Cleared auth cookie:');

    logger.dev('[SuperAdminLogout] Full session cleanup completed (super admin + user)');
    redirectAfter(finalRedirectPath, REDIRECT_DELAY_MS);
  } catch (error) {
    logger.error(' [SuperAdminLogout] Error during logout:', error);
    redirectAfter(finalRedirectPath, FALLBACK_REDIRECT_DELAY_MS);
  }
}

export function emergencySuperAdminLogout(redirectPath: string = '/auth/login'): void {
  const finalRedirectPath = normalizeRedirectPath(redirectPath);

  if (!isBrowser()) {
    return;
  }

  try {
    clearSuperAdminSession();

    localStorage.clear();
    sessionStorage.clear();
    clearCookiesByPredicate(isAuthCookie, ' [EmergencySuperAdminLogout] Cleared auth cookie:');

    redirectAfter(finalRedirectPath, REDIRECT_DELAY_MS);
  } catch (error) {
    logger.error(' [EmergencySuperAdminLogout] Error:', error);
    window.location.href = finalRedirectPath;
  }
}

export function cleanupSuperAdminSessionCookie(): void {
  if (!isBrowser()) return;

  const hasCookie = document.cookie.includes(SUPER_ADMIN_COOKIE);
  if (!hasCookie) return;

  logger.dev('[Cleanup] Removing super-admin-session cookie');
  removeCookieByName(SUPER_ADMIN_COOKIE);

  try {
    localStorage.removeItem('super-admin-session-verified');
    localStorage.removeItem('super-admin-user-id');
  } catch (e) {
    logger.error('[Cleanup] Error clearing localStorage:', e);
  }
}

export function hasSuperAdminSession(): boolean {
  if (!isBrowser()) return false;
  return document.cookie.includes(SUPER_ADMIN_COOKIE);
}

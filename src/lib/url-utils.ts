import { logger } from './logger';

type EnvironmentConfig = {
  baseUrl: string;
  isProduction: boolean;
  isDevelopment: boolean;
  isVercel: boolean;
  environment: string;
};

const LOCALHOST_URL = 'http://localhost:3000';

function normalizeBasePath(basePath: string): string {
  const trimmed = basePath.trim();
  if (!trimmed || trimmed === '/') {
    return '';
  }
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

const configuredBasePath = process.env.NEXT_PUBLIC_APP_BASE_PATH || '';
export const APP_BASE_PATH = normalizeBasePath(configuredBasePath);

function ensureLeadingSlash(path: string): string {
  return path.startsWith('/') ? path : `/${path}`;
}

function isAbsoluteHttpUrl(path: string): boolean {
  return /^https?:\/\//i.test(path);
}

function getRootUrlFromEnv(): string {
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL;
  }

  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }

  if (process.env.NEXT_PUBLIC_BASE_URL) {
    return process.env.NEXT_PUBLIC_BASE_URL;
  }

  return LOCALHOST_URL;
}

function buildFullUrl(path: string): string {
  return `${getBaseUrl()}${path}`;
}

function normalizeDuplicateBasePath(pathname: string): string {
  if (!APP_BASE_PATH) return pathname;
  const duplicatedPrefix = `${APP_BASE_PATH}${APP_BASE_PATH}`;
  if (!pathname) return pathname;
  if (pathname === duplicatedPrefix) return APP_BASE_PATH;
  if (pathname.startsWith(`${duplicatedPrefix}/`)) {
    return pathname.replace(duplicatedPrefix, APP_BASE_PATH);
  }
  return pathname;
}

export function withAppBasePath(path: string): string {
  if (!path) {
    return APP_BASE_PATH || '/';
  }

  if (isAbsoluteHttpUrl(path)) {
    try {
      const url = new URL(path);
      url.pathname = normalizeDuplicateBasePath(url.pathname);
      if (APP_BASE_PATH && !url.pathname.startsWith(APP_BASE_PATH)) {
        url.pathname = `${APP_BASE_PATH}${ensureLeadingSlash(url.pathname)}`;
      }
      url.pathname = normalizeDuplicateBasePath(url.pathname);
      return url.toString();
    } catch {
      return path;
    }
  }

  const normalizedPath = normalizeDuplicateBasePath(path);

  if (!APP_BASE_PATH) {
    return ensureLeadingSlash(normalizedPath);
  }

  if (normalizedPath.startsWith(APP_BASE_PATH)) {
    return normalizedPath;
  }

  if (normalizedPath.startsWith('/')) {
    return normalizeDuplicateBasePath(`${APP_BASE_PATH}${normalizedPath}`);
  }

  return normalizeDuplicateBasePath(`${APP_BASE_PATH}/${normalizedPath}`);
}

export function getBaseUrl(): string {
  return getRootUrlFromEnv();
}

export function getClientBaseUrl(): string {
  if (typeof window !== 'undefined') {
    return window.location.origin;
  }

  return getBaseUrl();
}

export function getEmailConfirmationUrl(path: string = '/auth/login?verified=true'): string {
  return buildFullUrl(path);
}

export function getDashboardUrl(path: string = '/dashboard'): string {
  return buildFullUrl(path);
}

export function getPasswordResetUrl(path: string = '/auth/reset-password'): string {
  return buildFullUrl(path);
}

export function getAuthCallbackUrl(): string {
  return buildFullUrl('/auth/callback');
}

export function isSameOrigin(url: string): boolean {
  try {
    const baseUrl = getBaseUrl();
    const urlObj = new URL(url);
    const baseUrlObj = new URL(baseUrl);

    return urlObj.origin === baseUrlObj.origin;
  } catch {
    return false;
  }
}

export function getInternalApiUrl(path: string): string {
  return buildFullUrl(path);
}

export function getEnvironmentConfig(): EnvironmentConfig {
  const baseUrl = getBaseUrl();
  const isProduction = process.env.NODE_ENV === 'production';
  const isDevelopment = process.env.NODE_ENV === 'development';
  const isVercel = !!process.env.VERCEL_URL;

  return {
    baseUrl,
    isProduction,
    isDevelopment,
    isVercel,
    environment: process.env.NODE_ENV || 'development'
  };
}

export function logEnvironmentConfig() {
  const config = getEnvironmentConfig();

  logger.dev('[Environment] Configuration:', {
    baseUrl: config.baseUrl,
    environment: config.environment,
    isProduction: config.isProduction,
    isVercel: config.isVercel,
    envVars: {
      NEXT_PUBLIC_APP_URL: !!process.env.NEXT_PUBLIC_APP_URL,
      VERCEL_URL: !!process.env.VERCEL_URL,
      NEXT_PUBLIC_BASE_URL: !!process.env.NEXT_PUBLIC_BASE_URL
    }
  });

  return config;
}

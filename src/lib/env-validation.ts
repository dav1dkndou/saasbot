import { logger } from './logger';

const _REQUIRED_ENV_KEYS = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
] as const;

const OPTIONAL_ENV_KEYS_WITH_DEFAULTS: Record<string, string> = {
  NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
  NEXT_PUBLIC_BASE_URL: 'http://localhost:3000',
};

type OptionalEnvKey = keyof typeof OPTIONAL_ENV_KEYS_WITH_DEFAULTS;

function isMissingEnvValue(value: string | undefined): boolean {
  return !value || value === 'undefined' || value === '';
}

function hasValidEnvValue(value: string | undefined): value is string {
  return !isMissingEnvValue(value);
}

export function getEnvFallbacks() {
  return { ...OPTIONAL_ENV_KEYS_WITH_DEFAULTS };
}

export function getEnvWithFallback(key: string): string {
  const value = process.env[key];
  const fallbacks = getEnvFallbacks();

  if (hasValidEnvValue(value)) {
    return value;
  }

  const fallback = fallbacks[key as OptionalEnvKey];
  if (fallback) {
    logger.warn(`Using fallback value for ${key}`);
    return fallback;
  }

  throw new Error(`Environment variable ${key} is required but not set`);
}

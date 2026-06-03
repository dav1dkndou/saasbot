import { logger } from './logger';

type ValidationResult = { valid: true } | { valid: false; message: string };
type SanitizedCredentials = { email: string; password: string; valid: true } | { email: ''; password: ''; valid: false; error: string };

const MASKED_PASSWORD_FALLBACK = '***';
const MASKED_EMAIL_FALLBACK = '***@***.com';
const MASKED_SENSITIVE_VALUE = '***MASKED***';
const EMAIL_MAX_LENGTH = 254;
const PASSWORD_MIN_LENGTH = 6;
const PASSWORD_MAX_LENGTH = 128;
const IMPORT_PASSWORD_MAX_LENGTH = 256;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTROL_CHARACTERS_REGEX = /[\x00-\x1F\x7F]/g;
const UNSAFE_ANGLE_BRACKETS_REGEX = /[<>]/g;
const NON_PRINTABLE_REGEX = /[^\x20-\x7E\u00A0-\uFFFF]/g;
const WEAK_PASSWORDS = ['password', '123456', 'qwerty', 'abc123', 'admin'];
const SENSITIVE_FIELD_MARKERS = ['password', 'token', 'secret', 'api_key', 'apikey', 'privatekey'];

function normalizeString(value: string): string {
  return value.trim().replace(CONTROL_CHARACTERS_REGEX, '');
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

export function maskPassword(password: string): string {
  if (!isNonEmptyString(password)) {
    return MASKED_PASSWORD_FALLBACK;
  }

  if (password.length <= 3) {
    return MASKED_PASSWORD_FALLBACK;
  }

  const lastChars = password.slice(-3);
  const maskedPart = '*'.repeat(Math.min(password.length - 3, 8));

  return maskedPart + lastChars;
}

export function maskEmail(email: string): string {
  if (!isNonEmptyString(email) || !email.includes('@')) {
    return MASKED_EMAIL_FALLBACK;
  }

  const [localPart = '', domain = '***.com'] = email.split('@');

  if (!localPart) {
    return MASKED_EMAIL_FALLBACK;
  }

  if (localPart.length <= 2) {
    return `${localPart[0]}***@${domain}`;
  }

  const maskedLocal = `${localPart.slice(0, 2)}***`;
  return `${maskedLocal}@${domain}`;
}

export function isValidEmail(email: string): boolean {
  if (!isNonEmptyString(email)) {
    return false;
  }

  if (email.length > EMAIL_MAX_LENGTH) {
    return false;
  }

  if (email.startsWith('.') || email.endsWith('.')) {
    return false;
  }

  if (email.includes('..')) {
    return false;
  }

  return EMAIL_REGEX.test(email);
}

export function validatePassword(password: string): ValidationResult {
  if (!isNonEmptyString(password)) {
    return { valid: false, message: 'Password tidak boleh kosong' };
  }

  if (password.length < PASSWORD_MIN_LENGTH) {
    return { valid: false, message: 'Password minimal 6 karakter' };
  }

  if (password.length > PASSWORD_MAX_LENGTH) {
    return { valid: false, message: 'Password maksimal 128 karakter' };
  }

  const lower = password.toLowerCase();
  if (WEAK_PASSWORDS.some((weak) => lower.includes(weak))) {
    return { valid: false, message: 'Password terlalu lemah' };
  }

  return { valid: true };
}

export function validatePasswordForImport(password: string): ValidationResult {
  if (!isNonEmptyString(password)) {
    return { valid: false, message: 'Password tidak boleh kosong' };
  }

  if (password.length < 1) {
    return { valid: false, message: 'Password tidak boleh kosong' };
  }

  if (password.length > IMPORT_PASSWORD_MAX_LENGTH) {
    return { valid: false, message: 'Password maksimal 256 karakter' };
  }

  return { valid: true };
}

export function sanitizeCredentialsForImport(email: string, password: string): SanitizedCredentials {
  const sanitizedEmail = isNonEmptyString(email) ? normalizeString(email) : '';
  const sanitizedPassword = isNonEmptyString(password) ? normalizeString(password) : '';

  if (!sanitizedEmail || sanitizedEmail.length < 1) {
    return { email: '', password: '', valid: false, error: 'Email/username tidak boleh kosong' };
  }

  if (sanitizedEmail.length > EMAIL_MAX_LENGTH) {
    return { email: '', password: '', valid: false, error: 'Email/username terlalu panjang' };
  }

  const passwordValidation = validatePasswordForImport(sanitizedPassword);
  if (!passwordValidation.valid) {
    return { email: '', password: '', valid: false, error: passwordValidation.message ?? 'Password tidak valid' };
  }

  return {
    email: sanitizedEmail.toLowerCase(),
    password: sanitizedPassword,
    valid: true
  };
}

export function sanitizeString(input: string): string {
  if (!isNonEmptyString(input)) {
    return '';
  }

  return input
    .trim()
    .replace(UNSAFE_ANGLE_BRACKETS_REGEX, '')
    .replace(CONTROL_CHARACTERS_REGEX, '')
    .replace(NON_PRINTABLE_REGEX, '');
}

export function sanitizeCredentials(email: string, password: string): SanitizedCredentials {
  const sanitizedEmail = sanitizeString(email).toLowerCase();
  const sanitizedPassword = sanitizeString(password);

  if (!isValidEmail(sanitizedEmail)) {
    return { email: '', password: '', valid: false, error: 'Format email tidak valid' };
  }

  const passwordValidation = validatePassword(sanitizedPassword);
  if (!passwordValidation.valid) {
    return { email: '', password: '', valid: false, error: passwordValidation.message ?? 'Password tidak valid' };
  }

  return {
    email: sanitizedEmail,
    password: sanitizedPassword,
    valid: true
  };
}

export function requireEnvVar(varName: string, value: string | undefined): string {
  if (!value || value.trim().length === 0) {
    throw new Error(`Environment variable ${varName} is not configured. Please set it in your .env file.`);
  }
  return value;
}

export function logSensitive(message: string, sensitiveData: Record<string, unknown>) {
  const masked = Object.fromEntries(
    Object.entries(sensitiveData).map(([key, value]) => {
      const normalizedKey = key.toLowerCase().replace(/[_-]/g, '');

      if (SENSITIVE_FIELD_MARKERS.some((field) => normalizedKey.includes(field))) {
        return [key, MASKED_SENSITIVE_VALUE];
      }

      if (normalizedKey.includes('email')) {
        return [key, maskEmail(String(value ?? ''))];
      }

      return [key, value];
    })
  );

  logger.dev(message, masked);
}

export function createSafeCredentialDisplay(
  email: string,
  password: string
): {
  displayEmail: string;
  displayPassword: string;
  copyableEmail: string;
  copyablePassword: string;
} {
  return {
    displayEmail: email,
    displayPassword: maskPassword(password),
    copyableEmail: email,
    copyablePassword: password
  };
}

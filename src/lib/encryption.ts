import { logger } from './logger';
import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const KEY_LENGTH = 32;
const IV_LENGTH = 16;
const AUTH_TAG_LENGTH = 16;
const PBKDF2_SALT = 'salt';
const PBKDF2_ITERATIONS = 100000;

function getEncryptionKey(): Buffer {
  const envKey = process.env.ENCRYPTION_KEY;

  if (envKey) {
    return Buffer.from(envKey, 'hex');
  }

  const secret = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!secret) {
    throw new Error('ENCRYPTION_KEY or NEXT_PUBLIC_SUPABASE_ANON_KEY environment variable is required');
  }
  return crypto.pbkdf2Sync(secret, PBKDF2_SALT, PBKDF2_ITERATIONS, KEY_LENGTH, 'sha256');
}

export function encrypt(text: string): string {
  try {
    const key = getEncryptionKey();
    const iv = crypto.randomBytes(IV_LENGTH);

    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');

    const authTag = cipher.getAuthTag();

    return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
  } catch (error) {
    logger.error('Encryption error:', error);
    throw new Error('Failed to encrypt data');
  }
}

function parseEncryptedParts(encryptedText: string): [string, string, string] | null {
  const parts = encryptedText.split(':');
  if (parts.length !== 3) {
    return null;
  }

  const [ivHex, authTagHex, payload] = parts;
  const isValid = ivHex.length === IV_LENGTH * 2 && authTagHex.length === AUTH_TAG_LENGTH * 2;

  if (!isValid) {
    return null;
  }

  return [ivHex, authTagHex, payload];
}

export function decrypt(encryptedText: string): string {
  try {
    if (!encryptedText) {
      return encryptedText;
    }

    const parsedParts = parseEncryptedParts(encryptedText);
    if (!parsedParts) {
      return encryptedText;
    }

    const [ivHex, authTagHex, encrypted] = parsedParts;
    const key = getEncryptionKey();
    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');

    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  } catch (error) {
    logger.warn('Decryption warning: returning original text', (error as Error).message);
    return encryptedText;
  }
}

export function hash(data: string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export function generateOTP(length: number = 6): string {
  const digits = '0123456789';
  let otp = '';

  for (let i = 0; i < length; i++) {
    const randomIndex = crypto.randomInt(0, digits.length);
    otp += digits[randomIndex];
  }

  return otp;
}

export function generateToken(length: number = 32): string {
  return crypto.randomBytes(length).toString('hex');
}

export function isValidEncryptedFormat(encryptedText: string): boolean {
  return parseEncryptedParts(encryptedText) !== null;
}

export function maskSensitiveData(data: string, visibleChars: number = 2): string {
  if (data.length <= visibleChars * 2) {
    return '*'.repeat(data.length);
  }

  const start = data.substring(0, visibleChars);
  const end = data.substring(data.length - visibleChars);
  const masked = '*'.repeat(data.length - visibleChars * 2);

  return `${start}${masked}${end}`;
}

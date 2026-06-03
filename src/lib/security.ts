import validator from 'validator'
import DOMPurify from 'isomorphic-dompurify'

type ValidationResult = { valid: true } | { valid: false; error: string }

const USERNAME_MIN_LENGTH = 3
const USERNAME_MAX_LENGTH = 32
const NAME_MAX_LENGTH = 100
const DESCRIPTION_MAX_LENGTH = 500
const BOT_TOKEN_MIN_LENGTH = 20
const BOT_TOKEN_SECRET_MIN_LENGTH = 10

const STRICT_SANITIZE_POLICY = {
  ALLOWED_TAGS: [],
  ALLOWED_ATTR: []
}

const BASIC_TEXT_POLICY = {
  ALLOWED_TAGS: ['b', 'i', 'em', 'strong', 'br'],
  ALLOWED_ATTR: []
}

const DESCRIPTION_POLICY = {
  ALLOWED_TAGS: ['b', 'i', 'em', 'strong', 'br', 'p'],
  ALLOWED_ATTR: []
}

function sanitizeWithPolicy(input: string, policy: { ALLOWED_TAGS: string[]; ALLOWED_ATTR: string[] }): string {
  return DOMPurify.sanitize(input, policy)
}

function clampLength(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value
  }

  return value.slice(0, maxLength)
}

function invalid(error: string): ValidationResult {
  return { valid: false, error }
}

function valid(): ValidationResult {
  return { valid: true }
}

export function sanitizeHtml(dirty: string): string {
  return sanitizeWithPolicy(dirty, STRICT_SANITIZE_POLICY)
}

export function sanitizeText(text: string): string {
  return sanitizeWithPolicy(text, BASIC_TEXT_POLICY)
}

export function validateUsername(username: string): { valid: boolean; error?: string; sanitized?: string } {
  const cleaned = username.replace(/^@/, '')

  if (cleaned.length < USERNAME_MIN_LENGTH) {
    return { valid: false, error: 'Username minimal 3 karakter' }
  }

  if (cleaned.length > USERNAME_MAX_LENGTH) {
    return { valid: false, error: 'Username maksimal 32 karakter' }
  }

  if (!/^[a-zA-Z0-9_]+$/.test(cleaned)) {
    return { valid: false, error: 'Username hanya boleh huruf, angka, dan underscore' }
  }

  return { valid: true, sanitized: cleaned }
}

export function validateBotToken(token: string): ValidationResult {
  if (!token || token.length < BOT_TOKEN_MIN_LENGTH) {
    return invalid('Token tidak valid')
  }

  const parts = token.split(':')
  if (parts.length !== 2) {
    return invalid('Format token tidak valid. Format: {bot_id}:{secret}')
  }

  const [botId, secret] = parts

  if (!/^\d+$/.test(botId)) {
    return invalid('Bot ID harus berupa angka')
  }

  if (secret.length < BOT_TOKEN_SECRET_MIN_LENGTH) {
    return invalid('Token secret terlalu pendek')
  }

  return valid()
}

export function validateEmail(email: string): ValidationResult {
  if (!validator.isEmail(email)) {
    return invalid('Format email tidak valid')
  }

  return valid()
}

export function validateUrl(url: string): ValidationResult {
  if (!url) {
    return valid()
  }

  if (!validator.isURL(url, { protocols: ['http', 'https'], require_protocol: true })) {
    return invalid('Format URL tidak valid. Harus dimulai dengan http:// atau https://')
  }

  return valid()
}

export function sanitizeName(name: string): string {
  const sanitized = sanitizeWithPolicy(name, STRICT_SANITIZE_POLICY).trim()
  return clampLength(sanitized, NAME_MAX_LENGTH)
}

export function sanitizeDescription(description: string): string {
  const sanitized = sanitizeWithPolicy(description, DESCRIPTION_POLICY).trim()
  return clampLength(sanitized, DESCRIPTION_MAX_LENGTH)
}

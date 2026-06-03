const DEFAULT_SLUG = 'store'
const MAX_UNIQUE_SLUG_ATTEMPTS = 1000

function normalizeToSlug(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function generateSlug(text: string): string {
  const normalized = normalizeToSlug(text)
  return normalized || DEFAULT_SLUG
}

export async function generateUniqueSlug(
  text: string,
  checkExists: (slug: string) => Promise<boolean>
): Promise<string> {
  const baseSlug = generateSlug(text)
  const baseAvailable = await checkExists(baseSlug)

  if (!baseAvailable) {
    return baseSlug
  }

  for (let counter = 1; counter <= MAX_UNIQUE_SLUG_ATTEMPTS; counter++) {
    const slug = `${baseSlug}-${counter}`
    const exists = await checkExists(slug)

    if (!exists) {
      return slug
    }
  }

  return `${baseSlug}-${Date.now()}`
}

import { logger } from './logger';
import type { Metadata } from 'sharp'

type SharpFactory = typeof import('sharp')

type ImageConfig = {
  width: number
  height: number
  quality: number
  format: 'webp'
  fit: 'cover' | 'contain' | 'fill' | 'inside' | 'outside'
  position: string
  withoutEnlargement?: boolean
}

type OptimizableImageType = 'logo' | 'banner'

let sharpInstance: SharpFactory | null = null

const ALLOWED_FORMATS = new Set(['jpeg', 'jpg', 'png', 'webp'])

async function getSharp() {
  if (typeof window !== 'undefined') {
    throw new Error('Sharp can only be used in server-side code')
  }

  if (!sharpInstance) {
    try {
      const sharpModule = await import('sharp')
      sharpInstance =
        (sharpModule as { default?: SharpFactory }).default ||
        (sharpModule as unknown as SharpFactory)
    } catch (error) {
      logger.error('Failed to load sharp:', error)
      throw new Error('Image processing library not available')
    }
  }
  return sharpInstance
}

export const IMAGE_CONFIG: Record<'logo' | 'banner' | 'thumbnail', ImageConfig> = {
  logo: {
    width: 512,
    height: 512,
    quality: 90,
    format: 'webp',
    fit: 'cover',
    position: 'center',
    withoutEnlargement: false
  },
  banner: {
    width: 1920,
    height: 400,
    quality: 85,
    format: 'webp',
    fit: 'cover',
    position: 'center',
    withoutEnlargement: false
  },
  thumbnail: {
    width: 150,
    height: 150,
    quality: 80,
    format: 'webp',
    fit: 'cover',
    position: 'center'
  }
}

async function readMetadata(buffer: Buffer): Promise<Metadata> {
  const sharp = await getSharp()
  return sharp(buffer).metadata()
}

async function optimizeByConfig(buffer: Buffer, config: ImageConfig): Promise<Buffer> {
  const sharp = await getSharp()

  let imagePipeline = sharp(buffer).resize(config.width, config.height, {
    fit: config.fit,
    position: config.position,
    ...(config.withoutEnlargement !== undefined ? { withoutEnlargement: config.withoutEnlargement } : {})
  })

  if (config.format === 'webp') {
    imagePipeline = imagePipeline.webp({ quality: config.quality })
  }

  return imagePipeline.toBuffer()
}

export async function validateImageDimensions(
  buffer: Buffer,
  maxWidth: number = 4000,
  maxHeight: number = 4000
): Promise<{ valid: boolean; error?: string; metadata?: Metadata }> {
  try {
    const metadata = await readMetadata(buffer)

    if (!metadata.width || !metadata.height) {
      return { valid: false, error: 'Tidak dapat membaca dimensi gambar' }
    }

    if (metadata.width > maxWidth || metadata.height > maxHeight) {
      return {
        valid: false,
        error: `Dimensi gambar terlalu besar. Maksimal ${maxWidth}x${maxHeight}px`
      }
    }

    return { valid: true, metadata }
  } catch (_error) {
    return {
      valid: false,
      error: 'File bukan gambar yang valid'
    }
  }
}

export async function optimizeLogo(buffer: Buffer): Promise<Buffer> {
  return optimizeByConfig(buffer, IMAGE_CONFIG.logo)
}

export async function optimizeBanner(buffer: Buffer): Promise<Buffer> {
  return optimizeByConfig(buffer, IMAGE_CONFIG.banner)
}

export async function createThumbnail(buffer: Buffer): Promise<Buffer> {
  return optimizeByConfig(buffer, IMAGE_CONFIG.thumbnail)
}

export async function optimizeImage(
  buffer: Buffer,
  imageType: OptimizableImageType
): Promise<{
  optimized: Buffer
  thumbnail: Buffer
  metadata: {
    originalSize: number
    optimizedSize: number
    thumbnailSize: number
    format: string
    width: number
    height: number
  }
}> {
  const originalSize = buffer.length

  const optimized = imageType === 'logo'
    ? await optimizeLogo(buffer)
    : await optimizeBanner(buffer)

  const thumbnail = await createThumbnail(buffer)
  const optimizedMetadata = await readMetadata(optimized)

  return {
    optimized,
    thumbnail,
    metadata: {
      originalSize,
      optimizedSize: optimized.length,
      thumbnailSize: thumbnail.length,
      format: optimizedMetadata.format || 'webp',
      width: optimizedMetadata.width || 0,
      height: optimizedMetadata.height || 0
    }
  }
}

export async function stripExifData(buffer: Buffer): Promise<Buffer> {
  const sharp = await getSharp()
  return sharp(buffer)
    .rotate()
    .withMetadata({})
    .toBuffer()
}

export async function validateImageFile(
  buffer: Buffer,
  maxSizeBytes: number = 5 * 1024 * 1024
): Promise<{ valid: boolean; error?: string }> {
  if (buffer.length > maxSizeBytes) {
    const maxSizeMB = maxSizeBytes / (1024 * 1024)
    return {
      valid: false,
      error: `Ukuran file terlalu besar. Maksimal ${maxSizeMB}MB`
    }
  }

  try {
    const metadata = await readMetadata(buffer)

    if (!metadata.format || !ALLOWED_FORMATS.has(metadata.format)) {
      return {
        valid: false,
        error: 'Format gambar tidak didukung. Gunakan JPEG, PNG, atau WebP'
      }
    }

    return { valid: true }
  } catch (_error) {
    return {
      valid: false,
      error: 'File bukan gambar yang valid atau corrupt'
    }
  }
}

export async function getImageInfo(buffer: Buffer): Promise<{
  format: string
  width: number
  height: number
  size: number
  hasAlpha: boolean
}> {
  const metadata = await readMetadata(buffer)

  return {
    format: metadata.format || 'unknown',
    width: metadata.width || 0,
    height: metadata.height || 0,
    size: buffer.length,
    hasAlpha: metadata.hasAlpha || false
  }
}

import { createServiceRoleSupabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';

const STORAGE_BUCKET = 'app-images';
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const DEFAULT_EXTENSION = 'jpg';
const ALLOWED_EXTENSIONS = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'] as const;

type ValidationResult =
  | { valid: true }
  | { valid: false; error: string };

type StorageFileItem = {
  name: string;
};

function getStorage() {
  return createServiceRoleSupabase().storage;
}

function getFileExtension(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase();
  return ext || DEFAULT_EXTENSION;
}

function makeRandomSuffix(length = 6): string {
  return Math.random().toString(36).slice(2, 2 + length);
}

function buildGeneratedFilename(originalFilename: string): string {
  return `${Date.now()}-${makeRandomSuffix()}.${getFileExtension(originalFilename)}`;
}

function normalizeFolderPath(folder: string): string {
  return folder.replace(/^\/+|\/+$/g, '');
}

function buildStoragePath(folder: string, filename: string): string {
  const normalizedFolder = normalizeFolderPath(folder);
  return normalizedFolder ? `${normalizedFolder}/${filename}` : filename;
}

function isAllowedImageExtension(extension: string): boolean {
  return ALLOWED_EXTENSIONS.includes(extension as (typeof ALLOWED_EXTENSIONS)[number]);
}

export async function initializeStorageBucket() {
  const storage = getStorage();

  try {
    const { data: buckets } = await storage.listBuckets();
    const bucketExists = buckets?.some((bucket) => bucket.name === STORAGE_BUCKET);

    if (!bucketExists) {
      const { error } = await storage.createBucket(STORAGE_BUCKET, {
        public: true,
        fileSizeLimit: MAX_FILE_SIZE_BYTES
      });

      if (error) {
        logger.error('Error creating storage bucket:', error);
        throw error;
      }

      logger.dev('Created storage bucket:', STORAGE_BUCKET);
    }
  } catch (error) {
    logger.error('Error initializing storage bucket:', error);
    logger.dev('Continuing without bucket initialization');
  }
}

export async function uploadToStorage(file: File, folder: string, filename?: string): Promise<{ url: string; path: string }> {
  const storage = getStorage();
  const resolvedFilename = filename || buildGeneratedFilename(file.name);
  const filePath = buildStoragePath(folder, resolvedFilename);

  try {
    const arrayBuffer = await file.arrayBuffer();

    const { error } = await storage.from(STORAGE_BUCKET).upload(filePath, arrayBuffer, {
      contentType: file.type,
      upsert: true
    });

    if (error) {
      logger.error('Error uploading file:', error);
      throw error;
    }

    const {
      data: { publicUrl }
    } = storage.from(STORAGE_BUCKET).getPublicUrl(filePath);

    return {
      url: publicUrl,
      path: filePath
    };
  } catch (error) {
    logger.error('Error in uploadToStorage:', error);
    throw error;
  }
}

export async function deleteFromStorage(filePath: string): Promise<void> {
  const storage = getStorage();

  try {
    const { error } = await storage.from(STORAGE_BUCKET).remove([filePath]);

    if (error) {
      logger.error('Error deleting file:', error);
      throw error;
    }

    logger.dev('File deleted from storage:', filePath);
  } catch (error) {
    logger.error('Error in deleteFromStorage:', error);
    throw error;
  }
}

export async function listStorageFiles(folder: string): Promise<StorageFileItem[]> {
  const storage = getStorage();
  const normalizedFolder = normalizeFolderPath(folder);

  try {
    const { data, error } = await storage.from(STORAGE_BUCKET).list(normalizedFolder);

    if (error) {
      logger.error('Error listing files:', error);
      throw error;
    }

    return data || [];
  } catch (error) {
    logger.error('Error in listStorageFiles:', error);
    throw error;
  }
}

export function validateImageFile(file: File): ValidationResult {
  if (!file.type.startsWith('image/')) {
    return { valid: false, error: 'File must be an image' };
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    return { valid: false, error: 'File size must be less than 5MB' };
  }

  const fileExtension = getFileExtension(file.name);

  if (!isAllowedImageExtension(fileExtension)) {
    return { valid: false, error: 'File must be a valid image format (JPG, PNG, GIF, WebP, SVG)' };
  }

  return { valid: true };
}

export function extractStoragePath(url: string): string | null {
  try {
    if (url.includes(STORAGE_BUCKET)) {
      const parts = url.split(`/${STORAGE_BUCKET}/`);
      return parts.length > 1 ? parts[1] : null;
    }
    return null;
  } catch (error) {
    logger.error('Error extracting storage path:', error);
    return null;
  }
}

export function generateAvatarFilename(profileId: string, originalFilename: string): string {
  const fileExtension = getFileExtension(originalFilename);
  const timestamp = Date.now();
  const randomSuffix = makeRandomSuffix();

  return `${profileId}-${timestamp}-${randomSuffix}.${fileExtension}`;
}

export function generateSystemFilename(settingKey: string, originalFilename: string): string {
  const fileExtension = getFileExtension(originalFilename);
  const timestamp = Date.now();
  const sanitizedKey = settingKey.replace(/[^a-zA-Z0-9]/g, '_');

  return `${sanitizedKey}_${timestamp}.${fileExtension}`;
}

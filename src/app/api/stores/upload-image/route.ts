import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase';
import { checkRateLimit } from '@/lib/rate-limit';
import { withErrorHandler, errorResponse, successResponse } from '@/features/common';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const dynamicParams = true;
export const revalidate = 0;

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'] as const;
const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_WINDOW = 15 * 60 * 1000;
const STORE_CACHE_TTL_MS = 20_000;

type ImageType = 'logo' | 'banner';

type StoreLookup = {
  id: string;
  user_id: string;
  logo_url?: string | null;
  banner_url?: string | null;
};

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const storeCache = new Map<string, CacheEntry<StoreLookup>>();
const storeInFlight = new Map<string, Promise<StoreLookup | null>>();

function isImageType(value: unknown): value is ImageType {
  return value === 'logo' || value === 'banner';
}

function getFromCache<T>(cache: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = cache.get(key);
  if (!entry) {
    return null;
  }
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function setCache<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number): void {
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function clearStoreCache(storeId: string): void {
  storeCache.delete(`store:${storeId}`);
}

async function getImageOptimizer() {
  return await import('@/lib/image-optimizer');
}

async function loadStoreById(storeId: string): Promise<StoreLookup | null> {
  const cacheKey = `store:${storeId}`;
  const cached = getFromCache(storeCache, cacheKey);
  if (cached) {
    return cached;
  }

  const inFlight = storeInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const loader = (async (): Promise<StoreLookup | null> => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase
      .from('stores')
      .select('id, user_id, logo_url, banner_url')
      .eq('id', storeId)
      .single();

    if (error || !data) {
      return null;
    }

    const store = data as StoreLookup;
    setCache(storeCache, cacheKey, store, STORE_CACHE_TTL_MS);
    return store;
  })();

  storeInFlight.set(cacheKey, loader);
  try {
    return await loader;
  } finally {
    storeInFlight.delete(cacheKey);
  }
}

export const POST = withErrorHandler(async (request: NextRequest) => {
  logger.dev('[Upload Image] Starting upload process...');

  const supabase = await createServerSupabase();
  const {
    data: { user },
    error: authError
  } = await supabase.auth.getUser();

  if (authError || !user) {
    logger.error(' [Upload Image] Auth error:', authError);
    return errorResponse('Unauthorized', 401);
  }

  const rateLimit = checkRateLimit(`upload:${user.id}`, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW);
  if (!rateLimit.allowed) {
    const resetDate = new Date(rateLimit.resetTime);
    return NextResponse.json(
      {
        success: false,
        error: 'Terlalu banyak upload. Silakan coba lagi nanti.',
        details: `Limit akan direset pada ${resetDate.toLocaleTimeString('id-ID')}`
      },
      {
        status: 429,
        headers: {
          'X-RateLimit-Limit': RATE_LIMIT_MAX.toString(),
          'X-RateLimit-Remaining': '0',
          'X-RateLimit-Reset': rateLimit.resetTime.toString()
        }
      }
    );
  }

  const formData = await request.formData();
  const file = formData.get('file');
  const storeIdRaw = formData.get('storeId');
  const imageTypeRaw = formData.get('imageType');

  const storeId = typeof storeIdRaw === 'string' ? storeIdRaw : '';
  const imageType = isImageType(imageTypeRaw) ? imageTypeRaw : null;

  if (!(file instanceof File)) {
    return errorResponse('No file provided', 400);
  }

  if (!storeId) {
    return errorResponse('Store ID required', 400);
  }

  if (!imageType) {
    return errorResponse('Invalid image type', 400);
  }

  if (!ALLOWED_TYPES.includes(file.type as (typeof ALLOWED_TYPES)[number])) {
    return errorResponse('Invalid image file', 400);
  }

  const store = await loadStoreById(storeId);

  if (!store) {
    logger.error(' [Upload Image] Store not found');
    return errorResponse('Store not found', 404);
  }

  if (store.user_id !== user.id) {
    logger.error(' [Upload Image] Unauthorized access attempt');
    return errorResponse('Unauthorized to modify this store', 403);
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const optimizer = await getImageOptimizer();

  const fileValidation = await optimizer.validateImageFile(buffer, MAX_FILE_SIZE);
  if (!fileValidation.valid) {
    return errorResponse(fileValidation.error || 'Invalid image file', 400);
  }

  await optimizer.validateImageDimensions(buffer, 10000, 10000);

  const optimized = await optimizer.optimizeImage(buffer, imageType);

  const suffix = Date.now();
  const fileName = `${storeId}-${imageType}-${suffix}.webp`;
  const thumbnailFileName = `${storeId}-${imageType}-${suffix}-thumb.webp`;
  const filePath = `stores/${storeId}/${fileName}`;
  const thumbnailPath = `stores/${storeId}/${thumbnailFileName}`;

  const { error: uploadError } = await supabase.storage.from('store-assets').upload(filePath, optimized.optimized, {
    contentType: 'image/webp',
    upsert: true,
    cacheControl: '31536000'
  });

  if (uploadError) {
    logger.error(' [Upload Image] Storage upload error:', {
      message: uploadError.message,
      name: uploadError.name,
      cause: uploadError.cause
    });

    if (uploadError.message?.includes('Bucket not found') || uploadError.message?.includes('bucket')) {
      return errorResponse('Storage bucket belum dibuat', 500);
    }

    return errorResponse('Failed to upload image', 500);
  }

  const { error: thumbnailError } = await supabase.storage.from('store-assets').upload(thumbnailPath, optimized.thumbnail, {
    contentType: 'image/webp',
    upsert: true,
    cacheControl: '31536000'
  });

  if (thumbnailError) {
    logger.warn('[Upload Image] Thumbnail upload failed:', thumbnailError.message);
  }

  const {
    data: { publicUrl }
  } = supabase.storage.from('store-assets').getPublicUrl(filePath);

  const {
    data: { publicUrl: thumbnailUrl }
  } = supabase.storage.from('store-assets').getPublicUrl(thumbnailPath);

  const updateField = imageType === 'logo' ? 'logo_url' : 'banner_url';
  const { error: updateError } = await supabase
    .from('stores')
    .update({ [updateField]: publicUrl })
    .eq('id', storeId);

  if (updateError) {
    logger.error(' [Upload Image] Database update error:', updateError);
    return errorResponse('Failed to update store', 500);
  }

  clearStoreCache(storeId);

  return successResponse({
    url: publicUrl,
    thumbnailUrl,
    imageType,
    metadata: {
      originalSize: optimized.metadata.originalSize,
      optimizedSize: optimized.metadata.optimizedSize,
      format: optimized.metadata.format,
      width: optimized.metadata.width,
      height: optimized.metadata.height
    },
    message: `${imageType === 'logo' ? 'Logo' : 'Banner'} uploaded successfully`
  });
});

export const DELETE = withErrorHandler(async (request: NextRequest) => {
  const supabase = await createServerSupabase();

  const {
    data: { user },
    error: authError
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return errorResponse('Unauthorized', 401);
  }

  const { searchParams } = new URL(request.url);
  const storeId = searchParams.get('storeId') || '';
  const imageTypeParam = searchParams.get('imageType');
  const imageType = isImageType(imageTypeParam) ? imageTypeParam : null;

  if (!storeId || !imageType) {
    return errorResponse('Missing parameters', 400);
  }

  const store = await loadStoreById(storeId);

  if (!store) {
    return errorResponse('Store not found', 404);
  }

  if (store.user_id !== user.id) {
    return errorResponse('Unauthorized', 403);
  }

  const currentUrl = imageType === 'logo' ? store.logo_url : store.banner_url;

  if (currentUrl) {
    const urlParts = currentUrl.split('/store-assets/');
    if (urlParts.length > 1 && urlParts[1]) {
      await supabase.storage.from('store-assets').remove([urlParts[1]]);
    }
  }

  const updateField = imageType === 'logo' ? 'logo_url' : 'banner_url';
  const { error: updateError } = await supabase
    .from('stores')
    .update({ [updateField]: null })
    .eq('id', storeId);

  if (updateError) {
    return errorResponse('Failed to update store', 500);
  }

  clearStoreCache(storeId);

  return successResponse({
    message: `${imageType === 'logo' ? 'Logo' : 'Banner'} removed successfully`
  });
});

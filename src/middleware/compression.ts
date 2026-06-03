import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';

const COMPRESSION_SENSITIVE_PATHS = [
  '/api/admin-bot/generate',
  '/api/api/super-admin/export',
  '/api/api/super-admin/activity-logs/export',
  '/api/products/',
  '/api/debug/compression'
];

const DOWNLOAD_PATH_KEYWORDS = ['/export', '/download', '/generate', 'export-selected'];

export function compressionMiddleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (!shouldApplyCompressionHandling(pathname)) {
    return NextResponse.next();
  }

  logger.dev('[CompressionMiddleware] Applying compression handling for:', pathname);
  const response = NextResponse.next();

  if (isFileDownloadEndpoint(pathname)) {
    response.headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
    response.headers.set('Pragma', 'no-cache');
    response.headers.set('Expires', '0');
    response.headers.set('X-Content-Type-Options', 'nosniff');

    logger.dev('[CompressionMiddleware] Applied file download headers');
  }

  if (isCompressionSensitiveEndpoint(pathname)) {
    response.headers.set('X-Compression-Handled', 'true');

    logger.dev('[CompressionMiddleware] Marked as compression sensitive');
  }

  return response;
}

function shouldApplyCompressionHandling(pathname: string): boolean {
  return COMPRESSION_SENSITIVE_PATHS.some((path) => pathname.includes(path))
    || pathname.includes('/export')
    || pathname.includes('/download')
    || pathname.includes('/generate');
}

function isFileDownloadEndpoint(pathname: string): boolean {
  return DOWNLOAD_PATH_KEYWORDS.some((keyword) => pathname.includes(keyword));
}

function isCompressionSensitiveEndpoint(pathname: string): boolean {
  return pathname.includes('/api/admin-bot/generate')
    || pathname.includes('/api/api/super-admin/export')
    || (pathname.includes('/api/products/') && pathname.includes('/accounts/export'));
}

export interface SafeResponseOptions {
  filename?: string;
  contentType?: string;
  headers?: Record<string, string>;
  disableCompression?: boolean;
}

const NO_CACHE_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-cache, no-store, must-revalidate',
  Pragma: 'no-cache',
  Expires: '0'
};

function buildResponseHeaders(options: SafeResponseOptions): Record<string, string> {
  const {
    filename,
    contentType = 'text/plain',
    headers = {}
  } = options;

  const responseHeaders: Record<string, string> = {
    'Content-Type': contentType,
    ...NO_CACHE_HEADERS,
    ...headers
  };

  if (filename) {
    responseHeaders['Content-Disposition'] = `attachment; filename="${filename}"`;
  }

  return responseHeaders;
}

export function createSafeResponse(content: string | ArrayBuffer, options: SafeResponseOptions = {}): Response {
  const responseHeaders = buildResponseHeaders(options);
  const responseBody: BodyInit = content;

  return new Response(responseBody, {
    status: 200,
    headers: responseHeaders
  });
}

function escapeCsvValue(value: unknown): string {
  const stringValue = String(value ?? '');

  if (stringValue.includes(',') || stringValue.includes('"') || stringValue.includes('\n')) {
    return `"${stringValue.replace(/"/g, '""')}"`;
  }

  return stringValue;
}

export function createSafeCSVResponse(data: Array<Record<string, unknown>>, filename: string): Response {
  if (!data || data.length === 0) {
    return createSafeResponse('', {
      filename,
      contentType: 'text/csv; charset=utf-8',
      disableCompression: true
    });
  }

  const headers = Object.keys(data[0]);
  const csvLines = [
    headers.join(','),
    ...data.map(row =>
      headers
        .map((header) => escapeCsvValue(row[header]))
        .join(',')
    )
  ];

  const csvContent = csvLines.join('\n');

  return createSafeResponse(csvContent, {
    filename,
    contentType: 'text/csv; charset=utf-8',
    disableCompression: true
  });
}

export function createSafeZIPResponse(zipBuffer: Buffer, filename: string): Response {
  const arrayBuffer: ArrayBuffer = zipBuffer.buffer.slice(zipBuffer.byteOffset, zipBuffer.byteOffset + zipBuffer.byteLength) as ArrayBuffer;

  return createSafeResponse(arrayBuffer, {
    filename,
    contentType: 'application/zip',
    disableCompression: true,
    headers: {
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

export function createSafeTextResponse(content: string, filename: string): Response {
  return createSafeResponse(content, {
    filename,
    contentType: 'text/plain; charset=utf-8',
    disableCompression: true
  });
}

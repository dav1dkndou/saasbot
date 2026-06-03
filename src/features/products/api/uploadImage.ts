import { apiInstance } from '@/lib/axios';

export interface UploadProductImageParams {
  file: File;
  folder?: string;
  accessToken: string;
}

export interface UploadProductImageResponse {
  success: boolean;
  url?: string;
  error?: string;
}

const IMAGE_UPLOAD_ENDPOINT = '/api/upload/image';
const DEFAULT_UPLOAD_FOLDER = 'products';

function createUploadFormData(params: UploadProductImageParams): FormData {
  const formData = new FormData();
  formData.append('file', params.file);
  formData.append('folder', params.folder || DEFAULT_UPLOAD_FOLDER);
  return formData;
}

function createUploadHeaders(accessToken: string) {
  return {
    'Content-Type': 'multipart/form-data',
    Authorization: `Bearer ${accessToken}`,
  } as const;
}

function ensureUploadSuccess(data: UploadProductImageResponse): UploadProductImageResponse {
  if (!data.success && data.error) {
    throw new Error(data.error);
  }

  return data;
}

export async function uploadProductImage(
  params: UploadProductImageParams
): Promise<UploadProductImageResponse> {
  const formData = createUploadFormData(params);
  const headers = createUploadHeaders(params.accessToken);

  const { data } = await apiInstance.post<UploadProductImageResponse>(IMAGE_UPLOAD_ENDPOINT, formData, {
    headers,
  });

  return ensureUploadSuccess(data);
}

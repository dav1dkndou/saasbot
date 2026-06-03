import { apiInstance } from '@/lib/axios';
import type { BroadcastParams, BroadcastResult, UploadImageResult } from '../types';

type BroadcastApiResponse = BroadcastResult & {
  error?: string;
};

type UploadImageApiResponse = UploadImageResult & {
  error?: string;
};

const BROADCAST_ENDPOINT = '/api/broadcast';
const UPLOAD_IMAGE_ENDPOINT = '/api/upload/image';
const BROADCAST_UPLOAD_FOLDER = 'broadcast';
const DEFAULT_BROADCAST_TIMEOUT_MS = 10000;

const createAuthHeaders = (accessToken: string): Record<string, string> => {
  return {
    Authorization: `Bearer ${accessToken}`,
  };
};

const getBroadcastId = (params: BroadcastParams): string => {
  return params.broadcast_id || crypto.randomUUID();
};

const ensureBroadcastSuccess = (response: BroadcastApiResponse): void => {
  if (!response.success && response.error) {
    throw new Error(response.error);
  }
};

const ensureUploadSuccess = (response: UploadImageApiResponse): void => {
  if (response.error) {
    throw new Error(response.error);
  }
};

export async function sendBroadcast(
  params: BroadcastParams,
  accessToken: string
): Promise<BroadcastResult> {
  const broadcastId = getBroadcastId(params);

  const { data } = await apiInstance.post<BroadcastApiResponse>(
    BROADCAST_ENDPOINT,
    {
      ...params,
      broadcast_id: broadcastId,
      client_timestamp: Date.now(),
    },
    {
      headers: createAuthHeaders(accessToken),
      timeout: DEFAULT_BROADCAST_TIMEOUT_MS,
    }
  );

  ensureBroadcastSuccess(data);

  return { ...data, broadcast_id: broadcastId };
}

export async function uploadBroadcastImage(
  file: File,
  accessToken: string
): Promise<string> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('folder', BROADCAST_UPLOAD_FOLDER);

  const { data } = await apiInstance.post<UploadImageApiResponse>(
    UPLOAD_IMAGE_ENDPOINT,
    formData,
    {
      headers: {
        ...createAuthHeaders(accessToken),
        'Content-Type': 'multipart/form-data',
      }
    }
  );

  ensureUploadSuccess(data);

  return data.url;
}

import { apiInstance } from '@/lib/axios';

interface UploadAvatarResponse {
  success: boolean;
  avatar_url?: string;
  error?: string;
}

interface RemoveAvatarResponse {
  success: boolean;
  error?: string;
}

const AVATAR_ENDPOINT = '/api/profile/avatar';
const MULTIPART_HEADERS = {
  'Content-Type': 'multipart/form-data',
} as const;
const DEFAULT_UPLOAD_ERROR_MESSAGE = 'Failed to upload avatar';

function createAvatarFormData(file: File): FormData {
  const formData = new FormData();
  formData.append('avatar', file);
  return formData;
}

function ensureRemoveAvatarSuccess(response: RemoveAvatarResponse): void {
  if (!response.success && response.error) {
    throw new Error(response.error);
  }
}

function extractAvatarUrl(response: UploadAvatarResponse): string {
  if (!response.success || !response.avatar_url) {
    throw new Error(response.error || DEFAULT_UPLOAD_ERROR_MESSAGE);
  }

  return response.avatar_url;
}

export async function uploadAvatar(file: File): Promise<string> {
  const formData = createAvatarFormData(file);
  const { data } = await apiInstance.post<UploadAvatarResponse>(AVATAR_ENDPOINT, formData, {
    headers: MULTIPART_HEADERS,
  });

  return extractAvatarUrl(data);
}

export async function removeAvatar(): Promise<void> {
  const { data } = await apiInstance.delete<RemoveAvatarResponse>(AVATAR_ENDPOINT);
  ensureRemoveAvatarSuccess(data);
}

'use client';

import { useMutation } from '@tanstack/react-query';
import { removeAvatar, uploadAvatar } from '../api/avatarApi';
import { handleApiError } from '@/features/common';
import { toast } from 'sonner';

function createErrorHandler(message: string) {
  return (error: unknown) => {
    handleApiError(error, message);
  };
}

export function useUploadAvatar() {
  return useMutation({
    mutationFn: uploadAvatar,
    onSuccess: () => {
      toast.success('Avatar uploaded successfully!');
    },
    onError: createErrorHandler('Failed to upload avatar'),
  });
}

export function useRemoveAvatar() {
  return useMutation({
    mutationFn: removeAvatar,
    onSuccess: () => {
      toast.success('Avatar removed successfully!');
    },
    onError: createErrorHandler('Failed to remove avatar'),
  });
}

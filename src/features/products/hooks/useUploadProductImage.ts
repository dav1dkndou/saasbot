'use client';

import { useMutation } from '@tanstack/react-query';
import { uploadProductImage } from '../api/uploadImage';
import { handleApiError } from '@/features/common';
import { toast } from 'sonner';

function handleUploadImageError(error: unknown): void {
  handleApiError(error, 'Gagal mengupload gambar');
}

export function useUploadProductImage() {
  return useMutation({
    mutationFn: uploadProductImage,
    onSuccess: () => {
      toast.success('Gambar berhasil diupload');
    },
    onError: handleUploadImageError,
  });
}

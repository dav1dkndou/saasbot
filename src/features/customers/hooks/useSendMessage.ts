'use client';

import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { sendMessage, type SendMessageParams } from '../api/sendMessage';

const SEND_SUCCESS_MESSAGE = 'Pesan berhasil dikirim!';
const SEND_FAILED_MESSAGE = 'Gagal mengirim pesan';

const resolveErrorMessage = (error: unknown): string => {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  return SEND_FAILED_MESSAGE;
};

export function useSendMessage() {
  return useMutation({
    mutationFn: (params: SendMessageParams) => sendMessage(params),
    onSuccess: () => {
      toast.success(SEND_SUCCESS_MESSAGE);
    },
    onError: (error: unknown) => {
      toast.error(resolveErrorMessage(error));
    },
  });
}

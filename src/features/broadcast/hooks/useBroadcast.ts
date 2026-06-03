'use client';

import { useMutation } from '@tanstack/react-query';
import { sendBroadcast, uploadBroadcastImage } from '../api/broadcastApi';
import type { BroadcastParams } from '../types';

type AccessToken = string;

interface BroadcastMutationParams {
  params: BroadcastParams;
  accessToken: AccessToken;
}

interface UploadMutationParams {
  file: File;
  accessToken: AccessToken;
}

const ALWAYS_NETWORK_MODE = 'always' as const;

export function useSendBroadcast() {
  return useMutation({
    mutationFn: (input: BroadcastMutationParams) => sendBroadcast(input.params, input.accessToken),
    retry: false,
    networkMode: ALWAYS_NETWORK_MODE,
  });
}

export function useUploadBroadcastImage() {
  return useMutation({
    mutationFn: (input: UploadMutationParams) => uploadBroadcastImage(input.file, input.accessToken),
    networkMode: ALWAYS_NETWORK_MODE,
  });
}

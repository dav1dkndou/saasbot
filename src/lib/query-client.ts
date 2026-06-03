import { CACHE_TIME, retryConfig } from '@/app/config/query-client';
import { QueryClient } from '@tanstack/react-query';

const defaultOptions = {
  queries: {
    gcTime: CACHE_TIME,
    retry: retryConfig.retry,
    refetchOnWindowFocus: true,
    refetchOnMount: true,
    refetchOnReconnect: true,
    retryOnMount: true,
    networkMode: 'online' as const
  },
  mutations: {
    retry: retryConfig.retry,
    networkMode: 'online' as const
  }
};

export function makeQueryClient() {
  return new QueryClient({
    defaultOptions
  });
}

export const queryClient = makeQueryClient();

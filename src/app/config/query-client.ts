export const STALE_TIME = 30 * 1000;
export const CACHE_TIME = 5 * 60 * 1000;

export const retryConfig = {
  retry: 2,
  retryDelay: (attemptIndex: number) => Math.min(1000 * 2 ** attemptIndex, 30000)
} as const;

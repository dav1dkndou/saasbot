import { useQuery } from '@tanstack/react-query';
import { fetchUserProfile } from '../api/fetchUserProfile';
import type { FetchProfileParams } from '../types';

const USER_PROFILE_QUERY_KEY = 'user-profile';
const THIRTY_MINUTES_IN_MS = 1000 * 60 * 30;

function isProfileQueryEnabled(params?: FetchProfileParams): boolean {
  return params?.enabled !== false;
}

export function useProfile(params?: FetchProfileParams) {
  return useQuery({
    queryKey: [USER_PROFILE_QUERY_KEY, params],
    queryFn: () => fetchUserProfile(),
    gcTime: THIRTY_MINUTES_IN_MS,
    enabled: isProfileQueryEnabled(params),
  });
}

'use client'

import { useMutation, useQuery } from '@tanstack/react-query'
import { sendHeartbeat, verifySuperAdmin, type HeartbeatResponse, type VerifySuperAdminResponse } from '../api/authApi'

const SUPER_ADMIN_VERIFY_QUERY_KEY = ['super-admin', 'verify'] as const
const SUPER_ADMIN_VERIFY_GC_TIME = 1000 * 60 * 10
const SUPER_ADMIN_VERIFY_STALE_TIME = 1000 * 60 * 5
const SUPER_ADMIN_VERIFY_RETRY = false

export function useVerifySuperAdmin(enabled = true) {
  return useQuery<VerifySuperAdminResponse, Error, VerifySuperAdminResponse, typeof SUPER_ADMIN_VERIFY_QUERY_KEY>({
    queryKey: SUPER_ADMIN_VERIFY_QUERY_KEY,
    queryFn: verifySuperAdmin,
    enabled,
    gcTime: SUPER_ADMIN_VERIFY_GC_TIME,
    staleTime: SUPER_ADMIN_VERIFY_STALE_TIME,
    retry: SUPER_ADMIN_VERIFY_RETRY,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false
  })
}

export function useAuthHeartbeat() {
  return useMutation<HeartbeatResponse, Error, void>({
    mutationFn: sendHeartbeat
  })
}

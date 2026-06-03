'use client'

import { useMutation } from '@tanstack/react-query'
import { generateAdminActivationCode } from '../api/generateAdminCode'
import type { GenerateAdminCodeParams, GenerateAdminCodeResponse } from '../types'

const GENERATE_ADMIN_CODE_RETRY_COUNT = 0

const runGenerateAdminCode = (params: GenerateAdminCodeParams) => generateAdminActivationCode(params)

export function useGenerateAdminCode() {
  return useMutation<GenerateAdminCodeResponse, Error, GenerateAdminCodeParams>({
    mutationFn: runGenerateAdminCode,
    retry: GENERATE_ADMIN_CODE_RETRY_COUNT
  })
}

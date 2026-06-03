import { useMutation } from '@tanstack/react-query'
import {
  createSuperAdminSession,
  type CreateSuperAdminSessionParams,
  type CreateSuperAdminSessionResponse
} from '../api/createSuperAdminSession'

const CREATE_SESSION_RETRY_COUNT = 0

const createSessionMutation = (params: CreateSuperAdminSessionParams) => createSuperAdminSession(params)

export function useCreateSuperAdminSessionMutation() {
  return useMutation<CreateSuperAdminSessionResponse, Error, CreateSuperAdminSessionParams>({
    mutationFn: createSessionMutation,
    retry: CREATE_SESSION_RETRY_COUNT
  })
}

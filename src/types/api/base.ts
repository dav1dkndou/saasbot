export type ApiSuccessFlag = true
export type ApiFailureFlag = false
export type ApiResponseFlag = ApiSuccessFlag | ApiFailureFlag
export type ApiMessage = string
export type ApiErrorMessage = string
export type ApiErrorCode = string

export interface ApiSuccessBase {
  success: ApiSuccessFlag
}

export interface ApiFailureBase {
  success: ApiFailureFlag
}

export interface ApiSuccessResponse<T> extends ApiSuccessBase {
  data: T
  message?: ApiMessage
}

export interface ApiErrorResponse extends ApiFailureBase {
  error: ApiErrorMessage
  code?: ApiErrorCode
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse

export interface PaginationMeta {
  total: number
  limit: number
  offset: number
  hasMore: boolean
}

export interface PaginatedResponse<T> extends ApiSuccessResponse<T[]> {
  pagination: PaginationMeta
}
